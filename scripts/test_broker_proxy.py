"""Regression contract for public browser routes and narrow proxy transitions."""
import importlib.util
import json
import tempfile
from unittest.mock import patch
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
IDENTITY = ROOT / 'infra/identity'
EXPECTED = {
    '/realms/jausi/protocol/openid-connect/auth',
    '/realms/jausi/protocol/openid-connect/logout',
    '/realms/jausi/login-actions/*',
    '/realms/jausi/broker/google/login',
    '/realms/jausi/broker/google/endpoint',
    '/realms/jausi/broker/after-first-broker-login',
    '/realms/jausi/broker/after-post-broker-login',
}


class BrokerProxyTest(unittest.TestCase):
    def test_exact_browser_routes_and_protection(self):
        for environment in ('staging', 'production'):
            with self.subTest(environment=environment):
                content = (IDENTITY / f'auth-{environment}.caddy').read_text()
                path = next(line for line in content.splitlines() if '@browser path ' in line)
                self.assertEqual(EXPECTED, set(path.split()[2:]))
                browser = content.split('handle @browser {', 1)[1]
                self.assertIn('header_up -Authorization', browser)
                self.assertEqual(environment == 'staging', 'basic_auth {' in browser)
                self.assertIn('respond 404', browser)
                self.assertNotIn('/realms/master', path)
                self.assertNotIn('/admin', path)

    def load_updater(self):
        spec = importlib.util.spec_from_file_location('broker_proxy', IDENTITY / 'update-broker-proxy.py')
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    def test_only_exact_previous_or_current_content_accepted(self):
        module = self.load_updater()
        for environment in ('staging', 'production'):
            candidate = (IDENTITY / f'auth-{environment}.caddy').read_bytes()
            previous = module.previous_proxy(candidate)
            self.assertNotEqual(candidate, previous)
            self.assertNotIn(b'after-first-broker-login', previous)
            self.assertNotIn(b'after-post-broker-login', previous)
            self.assertTrue(module.needs_update(previous, candidate))
            self.assertFalse(module.needs_update(candidate, candidate))
            with self.assertRaises(ValueError):
                module.needs_update(previous + b'\n# local changes\n', candidate)

    def test_staging_rolls_back_when_public_probe_fails(self):
        module = self.load_updater()
        candidate = (ROOT / 'infra/netcup/staging.caddy').read_bytes() + (IDENTITY / 'auth-staging.caddy').read_bytes()
        previous = module.previous_proxy(candidate)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'staging.caddy'
            path.write_bytes(previous)
            details = [{'Config': {'Labels': {'com.docker.compose.project': 'jausi-netcup'}},
                        'State': {'Running': True}, 'Mounts': [{'Destination': module.STAGING_TARGET, 'Source': str(path)}]}]
            with patch.object(module, 'STAGING', path), patch.object(module, 'command', return_value=json.dumps(details).encode()), \
                    patch.object(module, 'safe_read', return_value=previous), patch.object(module, 'exec_caddy', return_value=previous), \
                    patch.object(module, 'backup'), patch.object(module, 'health'), patch.object(module, 'validate_reload') as reload, \
                    patch.object(module, 'check_routes', side_effect=RuntimeError('probe failed')):
                with self.assertRaises(RuntimeError):
                    module.update('staging')
                self.assertEqual(previous, path.read_bytes())
                self.assertEqual(2, reload.call_count)

    def test_prepared_production_never_updates_mounted_proxy(self):
        module = self.load_updater()
        details = [{'Config': {'Labels': {'com.docker.compose.project': 'jausi-netcup'}},
                    'State': {'Running': True}, 'Mounts': [{'Destination': module.PRODUCTION_TARGET, 'Source': str(module.PRODUCTION)}]}]
        with patch.object(module, 'command', return_value=json.dumps(details).encode()), patch.object(module, 'safe_read') as read:
            with self.assertRaises(ValueError):
                module.update('production-prepared')
            read.assert_not_called()


if __name__ == '__main__':
    unittest.main()
