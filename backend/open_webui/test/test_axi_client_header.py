"""X-Axi-Client goes to axi's own connections only — today the axi tool
server (axi-mcp), recognised by the X-Axi-Agent-User marker (spec §3.6)."""
from open_webui.utils.headers import axi_client_header

AXI = {"headers": {"X-Axi-Agent-User": "{{USER_EMAIL}}"}}
GEMINI = {"model_ids": ["gemini-3.7-flash"]}


def test_forwarded_to_an_axi_connection():
    assert axi_client_header({"x-axi-client": " 899317 "}, AXI) == {"X-Axi-Client": "899317"}


def test_never_sent_to_a_third_party_connection():
    assert axi_client_header({"x-axi-client": "899317"}, GEMINI) == {}


def test_absent_or_malformed_header_sends_nothing():
    assert axi_client_header({}, AXI) == {}
    assert axi_client_header({"x-axi-client": "../x"}, AXI) == {}
    assert axi_client_header({"x-axi-client": "a" * 65}, AXI) == {}


# --- the axi tool server (axi-mcp) gets the active client too (2026-10-19) ---

import asyncio  # noqa: E402

from open_webui.utils.tools import build_tool_server_headers  # noqa: E402

AXI_MCP = {"type": "mcp", "auth_type": "none", "headers": {"X-Axi-Agent-User": "{{USER_EMAIL}}"}}
OTHER_MCP = {"type": "mcp", "auth_type": "none", "headers": {"X-Custom": "1"}}


class _Req:
    def __init__(self, headers):
        self.headers = headers


class _User:
    id, name, email, role, xplan_access = "u1", "U", "u@x", "user", True


def _headers(connection, client_header):
    req = _Req({"x-axi-client": client_header} if client_header is not None else {})
    headers, _ = asyncio.run(build_tool_server_headers(connection, req, _User()))
    return headers


def test_the_axi_tool_server_receives_the_active_client():
    assert _headers(AXI_MCP, " 899317 ").get("X-Axi-Client") == "899317"


def test_another_tool_server_never_does():
    assert "X-Axi-Client" not in _headers(OTHER_MCP, "899317")


def test_a_malformed_active_client_is_not_forwarded_to_the_tool_server():
    assert "X-Axi-Client" not in _headers(AXI_MCP, "../x")
