"""One-time owner console activation for the two Jausi Compose projects."""
import base64, fcntl, http.client, ipaddress, json, os, re, secrets
import signal, stat, subprocess, sys, tempfile, time, runpy, zipfile
from pathlib import Path
from app_identity_edge_plan import validate_app_edge

HERE = Path(__file__).resolve().parent
mapper = runpy.run_path(str(HERE / 'prepare-staging-role-mapper.py'))


def select(environment):
    global ROOT, APP, KC, HOST, PROJECT, SERVICE, EDGE, STAGING, TARGET
    require(environment in ('staging', 'production'))
    TARGET = environment
    STAGING = environment == 'staging'
    PROJECT = 'jausi-staging' if STAGING else 'jausi-netcup'
    SERVICE = 'staging-app' if STAGING else 'app'
    ROOT = Path('/opt') / PROJECT
    APP = PROJECT + '-' + SERVICE + '-1'
    KC = f'jausi-{environment}-identity-{environment}-keycloak-1'
    HOST = 'auth-staging.jausi.at' if STAGING else 'auth.jausi.at'
    EDGE = 'jausi-' + environment + '-edge'


READER = 'jausi-session-reader'
ADMIN_SCOPE = 'kc-admin-api'
LOCK = '/run/lock/jausi-release.lock'
BASE = 'http://127.0.0.1:8080/admin/realms/jausi/'
CLI = '/opt/keycloak/bin/kcadm.sh'
CONFIG = '/dev/shm/jausi-reader-' + secrets.token_hex(16)
ENV = {'HOME':'/root','PATH':'/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin'}
phase = 'initial checks'

status_file = None

def report(s):
    print('JAUSI ' + s, flush=True)
    if status_file is not None:
        print('JAUSI ' + s, file=status_file, flush=True)

def require(ok):
    if not ok:
        raise ValueError()

def run(*cmd, timeout=60):
    return subprocess.check_output(cmd, cwd=ROOT, env=ENV, stdin=subprocess.DEVNULL,
                                   stderr=subprocess.DEVNULL, timeout=timeout)

def inspect(container, project, service):
    obj = json.loads(run('docker','inspect',container))[0]
    labels = obj['Config']['Labels']
    require(labels['com.docker.compose.project']==project and
            labels['com.docker.compose.service']==service and obj['State']['Running'])
    if container == KC or STAGING:
        require(EDGE in obj['NetworkSettings']['Networks'])
    env = dict(row.split('=',1) for row in obj['Config']['Env'])
    return obj, env

def app_env():
    obj, env = inspect(APP,PROJECT,SERVICE)
    require(env['OIDC_ISSUER_URI']=='https://'+HOST+'/realms/jausi' and
            env['OIDC_CLIENT_ID']=='jausi' and env['SPRING_PROFILES_ACTIVE']=='identity')
    require(obj['Config']['Labels']['com.docker.compose.project.working_dir']==str(ROOT))
    return env

def uid(s):
    require(re.fullmatch(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',s))
    return s

def get(path,*params):
    return json.loads(run('docker','exec',KC,CLI,'get',
                          BASE.rstrip('/') + ('/' + path if path else ''),
                          *params,'--config',CONFIG))

def client(name):
    rows=get('clients','-q','clientId='+name)
    require(len(rows)==1 and rows[0]['clientId']==name and rows[0]['enabled'] is True)
    return uid(rows[0]['id'])

LOGIN = """set -eu
umask 077
exec /opt/keycloak/bin/kcadm.sh config credentials --server http://127.0.0.1:8080 --realm master --user "jausi-$2-admin" --config "$1"
"""

def login():
    global phase
    phase='temporary Keycloak login'
    print(f'Enter the {TARGET} Keycloak administrator password.',
          file=sys.stderr, flush=True)
    with open('/dev/tty', 'r+b', buffering=0) as terminal:
        result=subprocess.run(['docker','exec','-it',KC,'bash','-c',LOGIN,'_',CONFIG,TARGET],
            stdin=terminal,stdout=terminal,stderr=terminal,env=ENV,timeout=240)
    if result.returncode:
        report('Keycloak login failed. Inspect the master account before another attempt.')
        raise ValueError()
    report(f'{TARGET} administrator login passed')


def create(resource, payload):
    subprocess.run(['docker', 'exec', '-i', KC, CLI, 'create', BASE + resource,
                    '--config', CONFIG, '-f', '-'], input=json.dumps(payload).encode(),
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                   env=ENV, timeout=60)


def ensure_reader():
    if get('clients', '-q', 'clientId=' + READER) == []:
        create('clients', dict(clientId=READER, enabled=True, protocol='openid-connect',
                               serviceAccountsEnabled=True, publicClient=False,
                               implicitFlowEnabled=False, directAccessGrantsEnabled=False,
                               standardFlowEnabled=False))
        report('Created private reader')
    reader = client(READER)
    cfg = get('clients/' + reader)
    require(cfg['serviceAccountsEnabled'] is True and cfg['protocol'] == 'openid-connect'
            and all(cfg[k] is False for k in ('publicClient','implicitFlowEnabled',
                'directAccessGrantsEnabled','standardFlowEnabled')))
    user = uid(get('clients/' + reader + '/service-account-user')['id'])
    mgmt = client('realm-management')
    path = f'users/{user}/role-mappings/clients/{mgmt}'
    current = {row['name'] for row in get(path + '/composite')}
    needed = {'view-users', 'view-clients'}
    allowed(current | needed)
    if needed - current:
        create(path, [get(f'clients/{mgmt}/roles/{name}') for name in sorted(needed - current)])
    allowed({row['name'] for row in get(path + '/composite')})
    resource, assigned = admin_scope_assignment(reader)
    if not assigned:
        assign_admin_scope(resource, True)
    secret = get('clients/' + reader + '/client-secret')['value']
    require(re.fullmatch('[A-Za-z0-9_-]{20,128}', secret))
    return user, secret


def owner(email, app):
    rows = get('users', '-q', 'email=' + email, '-q', 'exact=true')
    require(len(rows) == 1)
    subject = uid(rows[0]['id'])
    path = 'users/' + subject
    user = get(path)
    require(user['enabled'] is True and user['emailVerified'] is True
            and user['email'].casefold() == email.casefold()
            and user['id'] == subject and not user.get('serviceAccountClientId'))
    google, = [link for link in get(path + '/federated-identity')
               if link['identityProvider'] == 'google']
    require(google['userId'])
    role = get(f'clients/{app}/roles/OWNER')
    require(role['name'] == 'OWNER' and role['clientRole'] is True
            and role['containerId'] == app and role['composite'] is False)
    role_id = uid(role['id'])
    mapping = path + '/role-mappings/clients/' + app
    if not any(row['id'] == role_id for row in get(mapping)):
        create(mapping, [role])
        report('Assigned Jausi OWNER')
    require(any(row['id'] == role_id for row in get(mapping)))
    return subject


def allowed(roles):
    require({'view-users','view-clients'} <= roles <=
            {'view-users','view-clients','query-users','query-clients','query-groups'})

class ReaderHttpError(Exception):
    def __init__(self,status):
        self.status=status

def verify(ip,app,user,secret,*,check_audience=True):
    global phase
    def request(path,auth,body=None):
        conn=http.client.HTTPConnection(ip,8080,timeout=10)
        try:
            conn.request('POST' if body else 'GET',path,body,{'Authorization':auth,
                'Content-Type':'application/x-www-form-urlencoded','X-Forwarded-Proto':'https',
                'X-Forwarded-Port':'443','X-Forwarded-Host':HOST})
            r=conn.getresponse()
            if r.status!=200:
                report(f'{phase}: HTTP {r.status}')
                raise ReaderHttpError(r.status)
            return json.loads(r.read(1048576))
        finally:
            conn.close()
    phase='reader client credentials test'
    auth='Basic '+base64.b64encode((READER+':'+secret).encode()).decode()
    token=request('/realms/jausi/protocol/openid-connect/token',auth,'grant_type=client_credentials')['access_token']
    claims=json.loads(base64.urlsafe_b64decode(token.split('.')[1]+'==='))
    require(claims['azp']==READER and claims['iss']=='https://'+HOST+'/realms/jausi')
    phase='reader token scope'
    allowed(set(claims['resource_access']['realm-management']['roles']))
    if check_audience:
        audience=claims['aud']
        require(ADMIN_SCOPE in claims['scope'].split() and
                ('https://'+HOST+'/admin/realms/jausi') in
                ([audience] if isinstance(audience,str) else audience))
    phase='reader user API'
    path='/admin/realms/jausi/users/'+user
    bearer='Bearer '+token
    require(request(path,bearer)['id']==user)
    for label,suffix in (('session','/sessions'),('effective client-role','/role-mappings/clients/'+app+'/composite')):
        phase=f'reader {label} API'
        require(isinstance(request(path+suffix,bearer),list))
    report('PASS reader roles, credential and three private read endpoints')

def admin_scope_assignment(reader):
    global phase
    phase='inspect reader Admin API scope'
    scopes=[scope for scope in get('client-scopes') if scope['name']==ADMIN_SCOPE]
    require(len(scopes)==1 and scopes[0]['protocol']=='openid-connect')
    scope=uid(scopes[0]['id'])
    defaults=f'clients/{reader}/default-client-scopes'
    optional=f'clients/{reader}/optional-client-scopes'
    require(not any(item['id']==scope for item in get(optional)))
    assigned=any(item['id']==scope for item in get(defaults))
    return f'{defaults}/{scope}', assigned

def assign_admin_scope(resource,enable):
    args=('update',BASE+resource,'-n') if enable else ('delete',BASE+resource)
    run('docker','exec',KC,CLI,*args,'--config',CONFIG)

def patch(raw, settings):
    lines=raw.decode().splitlines(keepends=True)
    remaining=dict(settings)
    for i,line in enumerate(lines):
        match=re.match(r'^\s*(?:export\s+)?([A-Z0-9_]+)\s*=(.*)$',line)
        if not match or match[1] not in settings:
            continue
        key=match[1]
        old=match[2].strip().strip('"').strip("'")
        require(key in remaining and old in ('',settings[key],*(['false'] if key.endswith(('_ENABLED','_VALIDATION')) else [])))
        if old!=settings[key]:
            lines[i]=key+'='+settings[key]+'\n'
        del remaining[key]
    if not remaining:
        return ''.join(lines).encode()
    return (''.join(lines).rstrip('\n')+'\n'+''.join(k+'='+v+'\n' for k,v in remaining.items())).encode()

def store(path,data):
    fd,tmp=tempfile.mkstemp(dir=ROOT)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp,path)
    finally:
        Path(tmp).unlink(missing_ok=True)

def healthy():
    try:
        run('docker','exec','jausi-netcup-caddy-1','wget','-q','-T','3','-O','/dev/null',
            f'http://{SERVICE}:8080/actuator/health',timeout=6)
        return True
    except subprocess.SubprocessError:
        return False

def restart():
    run('docker','compose','up','-d','--no-deps','--no-build','--pull','never','--force-recreate',SERVICE,timeout=140)
    for _ in range(35):
        if healthy():
            return
        time.sleep(3)
    raise TimeoutError()


def compose():
    return json.loads(run('docker', 'compose', 'config', '--format', 'json'))


def private(path):
    info = path.lstat()
    require(stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o077)
    return path.read_bytes()


def settings_for(app, subject, secret):
    return {'JAUSI_IDENTITY_APPLICATION_CLIENT_UUID': uid(app),
            'JAUSI_IDENTITY_SESSION_CLIENT_ID': READER,
            'JAUSI_IDENTITY_SESSION_CLIENT_SECRET': secret,
            'JAUSI_IDENTITY_LIVE_SESSION_SOURCE_ENABLED': 'true',
            'JAUSI_IDENTITY_LIVE_ROLE_SOURCE_ENABLED': 'true',
            'JAUSI_IDENTITY_STRICT_SESSION_VALIDATION': 'true',
            'JAUSI_ADMIN_OWNER_EXEMPT_SUBJECT': uid(subject),
            'JAUSI_ADMIN_CONSOLE_ENABLED': 'true', 'JAUSI_ADMIN_USERS_ENABLED': 'true',
            'JAUSI_ADMIN_AUDIT_ENABLED': 'true', 'JAUSI_ADMIN_OPERATIONS_ENABLED': 'true'}


def activate(settings, previous, patcher=patch):
    global phase
    phase = 'compose preflight'
    path = ROOT / 'app.env'
    old = private(path)
    new = patcher(old, settings)
    before = compose()
    service = before['services'][SERVICE]
    require(before['name'] == PROJECT and
            all(previous.get(k) == v for k,v in service['environment'].items()))
    require(json.loads(run('docker','image','inspect',service['image']))[0]['Id']
            == json.loads(run('docker','inspect',APP))[0]['Image'])
    files = {path: old}
    env = ROOT / '.env'
    edge = not STAGING and 'production-identity-edge' not in service['networks']
    if edge:
        original = private(env)
        overlay = ROOT / 'compose.production-app-identity.yml'
        content = (HERE / overlay.name).read_bytes()
        if not overlay.exists():
            store(overlay, content)
        require(private(overlay) == content)
        base = b'COMPOSE_FILE=compose.yml:compose.staging-proxy.yml:/opt/jausi-production-identity/compose.production-proxy.yml'
        require(original.splitlines().count(base) == 1)
        files[env] = original
    suffix = '.before-owner-' + secrets.token_hex(6)
    for file, data in files.items():
        store(ROOT / (file.name + suffix), data)
    report('Private config snapshot suffix ' + suffix)
    restarted = False
    try:
        if edge:
            store(env, original.replace(base, base + b':' + overlay.name.encode()))
            validate_app_edge(before, compose(), TARGET)
        store(path, new)
        model = compose()['services'][SERVICE]
        require(('edge' if STAGING else 'production-identity-edge') in model['networks'])
        require(model['environment'] == {**service['environment'], **settings})
        phase = 'app restart and health'
        restarted = True
        restart()
        actual = app_env()
        require(all(actual.get(k) == v for k,v in settings.items()))
        require(EDGE in json.loads(run('docker','inspect', APP))[0]['NetworkSettings']['Networks'])
    except BaseException:
        report('Restoring app configuration. Identity changes remain.')
        for file, data in files.items():
            store(file, data)
        if restarted:
            phase = 'rollback health'
            restart()
            phase = 'new app health (previous app restored)'
        raise


def main():
    global phase
    import backup
    from datetime import datetime, timezone
    require(os.geteuid() == 0 and sys.stdin.isatty())
    select(sys.argv[1])
    os.umask(0o077)
    phase = 'release lock (close admin tunnel first)'
    lock = os.open(LOCK, os.O_RDWR | os.O_NOFOLLOW)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    phase = 'installed release and environment'
    revision, digest = (ROOT / ('staged.release' if STAGING else 'release.current')).read_text().split()
    require(re.fullmatch('[a-f0-9]{40}', revision) and run('sha256sum','app.jar').decode().split()[0] == digest)
    with zipfile.ZipFile(ROOT / 'app.jar') as jar:
        require(b'jausi.admin.owner.exempt.subject' in jar.read('BOOT-INF/classes/at/jausi/account/CurrentRoles.class'))
    report(TARGET + ' verified release ' + revision[:8])
    previous = app_env()
    private(ROOT / 'app.env')
    kc, env = inspect(KC, f'jausi-{TARGET}-identity', TARGET + '-keycloak')
    require(env['KC_HOSTNAME'] == 'https://' + HOST and healthy())
    ip = ipaddress.ip_address(kc['NetworkSettings']['Networks'][EDGE]['IPAddress'])
    require(ip.version == 4 and ip.is_private and not ip.is_loopback and not ip.is_link_local)
    email = input('Verified Google email for Jausi OWNER on ' + TARGET + ': ').strip()
    require(re.fullmatch(r'[^@\s]+@[^@\s]+', email))
    phase = 'identity backup'
    backup.backup(*backup.ENVIRONMENTS[TARGET], datetime.now(timezone.utc))
    report('Verified Identity archive')
    try:
        login()
        phase = 'reader and permissions'
        app = client('jausi')
        user, secret = ensure_reader()
        require(secret != previous['OIDC_CLIENT_SECRET'])
        verify(str(ip), app, user, secret)
        phase = 'Jausi ID token mapper'
        if not mapper['inspect'](get, app):
            create(f'clients/{app}/protocol-mappers/models',
                   dict(name=mapper['NAME'], protocol='openid-connect',
                        protocolMapper=mapper['MAPPER'], config=mapper['CONFIG']))
            require(mapper['inspect'](get, app))
        phase = 'verified Google account and OWNER'
        subject = owner(email, app)
        report('Verified linked Google account and OWNER mapping')
    finally:
        run('docker','exec',KC,'rm','-f',CONFIG)
    activate(settings_for(app, subject, secret), previous)
    report(TARGET + ' healthy. Sign out and sign in again to check the console.')


if __name__=='__main__':
    def stop(*args):
        raise InterruptedError()
    for sig in (signal.SIGHUP,signal.SIGTERM):
        signal.signal(sig,stop)
    try:
        # Only sanitized operator progress. The SSH directory is private to the operator.
        require(len(sys.argv) == 2 and sys.argv[1] in ('staging', 'production'))
        status_file = (HERE / ('status-' + sys.argv[1])).open('x')
        os.fchmod(status_file.fileno(), 0o644)
        main()
    except BaseException:
        report('STOP '+phase)
        sys.exit(1)
