"""Planner switch + planner list (welcome email spec §5.5a). Real app, throwaway SQLite.

    cd backend && python -m pytest open_webui/test/test_planners.py
"""

import asyncio
import os
import tempfile

import pytest

_tmp = tempfile.mkdtemp(prefix='owui-planners-')
os.environ.setdefault('DATA_DIR', _tmp)
os.environ.setdefault('DATABASE_URL', f'sqlite:///{_tmp}/webui.db')
os.environ.setdefault('VECTOR_DB', 'chroma')

if not os.environ['DATABASE_URL'].startswith('sqlite'):
    pytest.skip('refusing to run against a non-SQLite database', allow_module_level=True)

from fastapi.testclient import TestClient  # noqa: E402

from open_webui.main import app  # noqa: E402
from open_webui.models.users import Users  # noqa: E402

ADMIN = {'name': 'Admin', 'email': 'padmin@example.com', 'password': 'AdminPassw0rd'}
PASSWORD = 'Abcdefgh2345'


def _auth(token):
    return {'Authorization': f'Bearer {token}'}


def _planner(user_id):
    return asyncio.run(Users.get_user_by_id(user_id)).is_planner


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


def _add_user(client, admin_token, email, name=None, role='user'):
    r = client.post('/api/v1/auths/add', headers=_auth(admin_token),
                    json={'name': name or email.split('@')[0], 'email': email, 'password': PASSWORD, 'role': role})
    assert r.status_code == 200, r.text
    return r.json()['id']


def _update(client, token, user_id, **fields):
    user = asyncio.run(Users.get_user_by_id(user_id))
    body = {'role': user.role, 'name': user.name, 'email': user.email, 'profile_image_url': user.profile_image_url, **fields}
    return client.post(f'/api/v1/users/{user_id}/update', headers=_auth(token), json=body)


def _token(client, email):
    return client.post('/api/v1/auths/signin', json={'email': email, 'password': PASSWORD}).json()['token']


def test_admin_switches_planner_on_and_off(client, admin_token):
    uid = _add_user(client, admin_token, 'pl1@example.com')
    assert _planner(uid) is False
    assert _update(client, admin_token, uid, is_planner=True).status_code == 200
    assert _planner(uid) is True
    assert _update(client, admin_token, uid, name='Renamed').status_code == 200
    assert _planner(uid) is True
    assert _update(client, admin_token, uid, is_planner=False).status_code == 200
    assert _planner(uid) is False


def test_a_user_cannot_make_themselves_a_planner(client, admin_token):
    uid = _add_user(client, admin_token, 'self@example.com')
    asyncio.run(Users.set_must_change_password_by_id(uid, False))
    token = _token(client, 'self@example.com')
    client.post('/api/v1/users/user/info/update', headers=_auth(token), json={'is_planner': True})
    assert _update(client, token, uid, is_planner=True).status_code in (401, 403)
    assert _planner(uid) is False


def test_any_signed_in_user_lists_the_planners_by_name(client, admin_token):
    zed = _add_user(client, admin_token, 'zed@example.com', 'Zed Planner')
    amy = _add_user(client, admin_token, 'amy@example.com', 'Amy Planner')
    rec = _add_user(client, admin_token, 'rec@example.com', 'Reception')
    pend = _add_user(client, admin_token, 'pend@example.com', 'Pending Planner', role='pending')
    _update(client, admin_token, zed, is_planner=True, job_title='Director')
    _update(client, admin_token, amy, is_planner=True)
    _update(client, admin_token, rec, job_title='Client Services')  # a title alone is not a planner
    _update(client, admin_token, pend, is_planner=True)
    asyncio.run(Users.set_must_change_password_by_id(rec, False))
    r = client.get('/api/v1/users/planners', headers=_auth(_token(client, 'rec@example.com')))
    assert r.status_code == 200, r.text
    got = [p for p in r.json() if p['email'] in {'zed@example.com', 'amy@example.com',
                                                  'rec@example.com', 'pend@example.com'}]
    assert got == [
        {'id': amy, 'name': 'Amy Planner', 'email': 'amy@example.com', 'job_title': None},
        {'id': zed, 'name': 'Zed Planner', 'email': 'zed@example.com', 'job_title': 'Director'},
    ]


def test_the_planner_list_needs_a_signed_in_user():
    # A fresh client: the module one carries the last sign-in's cookie.
    assert TestClient(app).get('/api/v1/users/planners').status_code in (401, 403)
