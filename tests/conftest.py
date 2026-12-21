"""
Shared fixtures for the Python SDK's integration tests.

These tests exercise the real BaseConsole server over real HTTP, using
the real bwrap sandbox driver -- nothing here is mocked. That means
two things have to be true on whatever host runs them: bubblewrap has
to be installed, and a server binary has to already be built. We don't
build it ourselves (these tests shouldn't need a Go toolchain just to
run), so BASECONSOLE_SERVER_BIN must point at one; if it doesn't,
these tests skip cleanly rather than failing, the same way the Go
suite skips when bwrap itself is missing.
"""

from __future__ import annotations

import os
import socket
import subprocess
import time
import urllib.error
import urllib.request

import pytest

from baseconsole import BaseConsole


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _wait_healthy(base_url: str, timeout: float = 10.0) -> None:
    deadline = time.monotonic() + timeout
    last_err: Exception | None = None
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(f"{base_url}/healthz", timeout=1) as resp:
                if resp.status == 200:
                    return
        except (urllib.error.URLError, ConnectionError) as e:
            last_err = e
        time.sleep(0.1)
    raise RuntimeError(f"server never became healthy: {last_err}")


@pytest.fixture(scope="session")
def server_binary() -> str:
    path = os.environ.get("BASECONSOLE_SERVER_BIN")
    if not path or not os.path.isfile(path):
        pytest.skip(
            "BASECONSOLE_SERVER_BIN is not set to a built server binary. "
            "Build one with `go build -o <path> ./cmd/server` and export "
            "BASECONSOLE_SERVER_BIN=<path> to run these integration tests."
        )
    return path


def _start_server(binary: str, tmp_path, api_key: str | None = None):
    port = _free_port()
    env = dict(os.environ)
    env["BASECONSOLE_ADDR"] = f":{port}"
    env["BASECONSOLE_STATE_DIR"] = str(tmp_path)
    if api_key:
        env["BASECONSOLE_API_KEY"] = api_key
    proc = subprocess.Popen(
        [binary], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT
    )
    base_url = f"http://127.0.0.1:{port}"
    try:
        _wait_healthy(base_url)
    except Exception:
        proc.terminate()
        out = proc.stdout.read().decode(errors="replace") if proc.stdout else ""
        raise RuntimeError(f"server failed to start:\n{out}")
    return proc, base_url


def _stop_server(proc) -> None:
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


@pytest.fixture()
def server(server_binary, tmp_path):
    proc, base_url = _start_server(server_binary, tmp_path)
    try:
        yield base_url
    finally:
        _stop_server(proc)


@pytest.fixture()
def server_with_key(server_binary, tmp_path):
    proc, base_url = _start_server(server_binary, tmp_path, api_key="test-key")
    try:
        yield base_url
    finally:
        _stop_server(proc)


@pytest.fixture()
def client(server) -> BaseConsole:
    return BaseConsole(server)
