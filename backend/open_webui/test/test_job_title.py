"""Job title per user (welcome email spec §5.5). Real app, throwaway SQLite.

    cd backend && python -m pytest open_webui/test/test_job_title.py
"""

import asyncio
import os
import tempfile

import pytest

_tmp = tempfile.mkdtemp(prefix='owui-title-')
os.environ.setdefault('DATA_DIR', _tmp)
os.environ.setdefault('DATABASE_URL', f'sqlite:///{_tmp}/webui.db')
os.environ.setdefault('VECTOR_DB', 'chroma')

if not os.environ['DATABASE_URL'].startswith('sqlite'):
    pytest.skip('refusing to run against a non-SQLite database', allow_module_level=True)

from fastapi.testclient import TestClient  # noqa: E402

from open_webui.main import app  # noqa: E402
from open_webui.models.users import Users  # noqa: E402

ADMIN = {'name': 'Admin', 'email': 'tadmin@example.com', 'password': 'AdminPassw0rd'}
PASSWORD = 'Abcdefgh2345'


def _auth(token):
    return {'Authorization': f'Bearer {token}'}


def _title(user_id):
    return asyncio.run(Users.get_user_by_id(user_id)).job_title


@pytest.fixture(scope='module')
def client():
    return TestClient(app)


@pytest.fixture(scope='module')
def admin_token(client):
    r = client.post('/api/v1/auths/signup', json=ADMIN)
    if r.status_code != 200:
        r = client.post('/api/v1/auths/signin', json={'email': ADMIN['email'], 'password': ADMIN['password']})
    assert r.status_code == 200, r.text
    return r.json()['token']


def _add_user(client, admin_token, email):
    r = client.post('/api/v1/auths/add', headers=_auth(admin_token),
                    json={'name': email.split('@')[0], 'email': email, 'password': PASSWORD, 'role': 'user'})
    assert r.status_code == 200, r.text
    return r.json()['id']


def _update(client, token, user_id, **fields):
    user = asyncio.run(Users.get_user_by_id(user_id))
    body = {'role': user.role, 'name': user.name, 'email': user.email, 'profile_image_url': user.profile_image_url, **fields}
    return client.post(f'/api/v1/users/{user_id}/update', headers=_auth(token), json=body)


def test_admin_sets_a_trimmed_title_and_clears_it(client, admin_token):
    uid = _add_user(client, admin_token, 'mari@example.com')
    assert _title(uid) is None
    assert _update(client, admin_token, uid, job_title='  Financial Planner ').status_code == 200
    assert _title(uid) == 'Financial Planner'
    assert _update(client, admin_token, uid, job_title='   ').status_code == 200
    assert _title(uid) is None


def test_a_title_over_100_characters_is_refused(client, admin_token):
    uid = _add_user(client, admin_token, 'long@example.com')
    r = _update(client, admin_token, uid, job_title='x' * 101)
    assert r.status_code == 400
    assert 'Job title is too long' in r.text
    assert _title(uid) is None


def test_editing_without_the_field_leaves_it_alone(client, admin_token):
    uid = _add_user(client, admin_token, 'keep@example.com')
    _update(client, admin_token, uid, job_title='Paraplanner')
    assert _update(client, admin_token, uid, name='Renamed').status_code == 200
    assert _title(uid) == 'Paraplanner'


def test_a_user_cannot_set_their_own(client, admin_token):
    uid = _add_user(client, admin_token, 'selft@example.com')
    asyncio.run(Users.set_must_change_password_by_id(uid, False))
    token = client.post('/api/v1/auths/signin', json={'email': 'selft@example.com', 'password': PASSWORD}).json()['token']
    client.post('/api/v1/users/user/info/update', headers=_auth(token), json={'job_title': 'CEO'})
    assert _update(client, token, uid, job_title='CEO').status_code in (401, 403)
    assert _title(uid) is None


def test_session_reports_the_title(client, admin_token):
    uid = _add_user(client, admin_token, 'sess@example.com')
    asyncio.run(Users.set_must_change_password_by_id(uid, False))
    _update(client, admin_token, uid, job_title='Financial Planner')
    signin = client.post('/api/v1/auths/signin', json={'email': 'sess@example.com', 'password': PASSWORD}).json()
    assert signin['job_title'] == 'Financial Planner'
    assert client.get('/api/v1/auths/', headers=_auth(signin['token'])).json()['job_title'] == 'Financial Planner'
