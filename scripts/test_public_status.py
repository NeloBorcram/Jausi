import json
from datetime import datetime, timedelta, timezone
import unittest
from unittest.mock import patch

import public_status as monitor


class PublicStatusTest(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026, 12, 29, 12, tzinfo=timezone.utc)

    def sample(self, state, time=None, version=None):
        return {'at': monitor.iso(time or self.now), 'state': state,
                'latencyMs': 42 if state == 'UP' else None, 'version': version}

    def test_strict_health_and_version_contract(self):
        with patch.object(monitor, 'json_get', side_effect=[{'status': 'UP'}, {'version': '0.8.0', 'revision': '12345678'}]):
            v = monitor.probe(self.now)
        self.assertEqual('UP', v['state'])
        self.assertEqual('0.8.0', v['version'])
        with patch.object(monitor, 'json_get', return_value={'status': 'DOWN'}):
            self.assertEqual('DOWN', monitor.probe(self.now)['state'])
        with patch.object(monitor, 'json_get', side_effect=OSError('untrusted secret details')):
            self.assertEqual('DOWN', monitor.probe(self.now)['state'])
        with patch.object(monitor, 'json_get', side_effect=[{'status': 'UP'}, {'version': '<script>'}]):
            self.assertIsNone(monitor.probe(self.now)['version'])

    def test_sample_retention_and_availability(self):
        old = self.sample('UP', self.now - timedelta(days=31))
        prior = self.sample('DOWN', self.now - timedelta(minutes=15))
        doc, _ = monitor.update({'samples': [old, prior]}, self.sample('UP', version='0.8.0'), self.now)
        self.assertEqual(2, doc['sampleCount'])
        self.assertEqual(50.0, doc['availabilityPercent'])
        self.assertEqual('0.8.0', doc['version'])
        self.assertEqual(2, len(doc['samples']))
        self.assertNotIn('secret', json.dumps(doc))

    def test_incident_requires_two_consecutive_samples_and_recovery(self):
        doc, event = monitor.update({}, self.sample('UP'), self.now)
        self.assertIsNone(event)
        later = self.now + timedelta(minutes=15)
        doc, event = monitor.update(doc, self.sample('DOWN', later), later)
        self.assertIsNone(event)
        later += timedelta(minutes=15)
        doc, event = monitor.update(doc, self.sample('DOWN', later), later)
        self.assertEqual('DOWN', event['state'])
        later += timedelta(minutes=15)
        doc, event = monitor.update(doc, self.sample('DOWN', later), later)
        self.assertIsNone(event)
        for i in range(2):
            later += timedelta(minutes=15)
            doc, event = monitor.update(doc, self.sample('UP', later), later)
        self.assertEqual('UP', event['state'])
        self.assertEqual(2, len(doc['incidents']))

    def test_delayed_samples_do_not_confirm_incident(self):
        prior = self.sample('DOWN', self.now - timedelta(hours=5))
        doc, event = monitor.update({'samples': [prior], 'confirmedState': 'UP'}, self.sample('DOWN'), self.now)
        self.assertIsNone(event)
        self.assertEqual('UP', doc['confirmedState'])

    def test_public_alert_destination_must_be_https_and_authenticated(self):
        for url, token in [('http://example.test/a', 'secret'), ('https://example.test/a', ''), ('https://u:p@example.test/a', 'secret')]:
            with self.assertRaises(ValueError):
                monitor.validate_alert(url, token)


if __name__ == '__main__':
    unittest.main()
