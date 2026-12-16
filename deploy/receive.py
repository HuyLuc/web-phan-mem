"""Install separately on the NOVIX host as a forced SSH command (Python 3.12)."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

ROOT = Path("/opt/novix")
CURRENT = ROOT / "current"
RELEASES = ROOT / "releases"
ENV = ROOT / "production.env"
BACKUPS = ROOT / "backups"
REMOTE = "https://github.com/HuyLuc/web-phan-mem.git"
SITE = "https://thieuhuyluc.cv"
COMPOSE = "deploy/docker-compose.shared.yml"
DIST = "frontend/dist"
LIMIT = 100 * 1024 * 1024


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def revision(command):
    match = re.fullmatch(r"deploy ([0-9a-f]{40})", command)
    require(match, "Expected deploy and a full Git commit")
    return match[1]


def receive(stream, dist):
    dist.mkdir(parents=True)
    size = 0
    with tarfile.open(fileobj=stream, mode="r|gz") as archive:
        for i, member in enumerate(archive):
            require(i < 5000, "Too many files")
            path = Path(member.name)
            require(not path.anchor and ".." not in path.parts, "Invalid path")
            if member.isdir():
                continue
            require(member.isfile() and not member.issparse(), "Expected a regular file")
            size += member.size
            require(size <= LIMIT and not any(p.startswith(".") for p in path.parts), "Invalid bundle")
            target = dist / path
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as out:
                shutil.copyfileobj(archive.extractfile(member), out)
    html = (dist / "index.html").read_text()
    assets = re.findall(r'(?:src|href)="(/assets/[\w.-]+)"', html)
    require(any(name.endswith(".js") for name in assets), "Missing JavaScript")
    require(all((dist / name[1:]).is_file() for name in assets), "Missing asset")


def run(*args, tag=None, timeout=360, stdout=subprocess.DEVNULL):
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    if tag:
        env["NOVIX_RELEASE"] = tag
    return subprocess.run(args, env=env, check=True, timeout=timeout, stdout=stdout,
                          stdin=subprocess.DEVNULL).stdout


def source(stage, sha, scratch):
    repo = scratch / "git"
    run("git", "clone", "-q", "--no-checkout", "--depth=1", "--branch=main", REMOTE, repo)
    head = run("git", "-C", repo, "rev-parse", "HEAD", stdout=subprocess.PIPE).decode().strip()
    require(head == sha, "Deployment superseded by a new push")
    run("git", "-C", repo, "archive", "-o", scratch / "src.tar", sha, "backend/app",
        "backend/alembic", "backend/alembic.ini", "backend/requirements.txt",
        "backend/.dockerignore", COMPOSE, "deploy/backend.Dockerfile")
    with tarfile.open(scratch / "src.tar") as archive:
        require(all(m.isfile() or m.isdir() for m in archive), "Unexpected source link")
        archive.extractall(stage, filter="data")


def digest_tree(base, paths):
    result = {}
    for name in paths:
        path = base / name
        for file in path.rglob("*") if path.is_dir() else [path]:
            if file.is_file() and "__pycache__" not in file.parts:
                result[str(file.relative_to(base))] = hashlib.sha256(
                    file.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
    return result


def compose(release, *args, tag=None):
    run("docker", "compose", "--env-file", ENV, "-p", "novix", "-f", release / COMPOSE,
        *args, tag=tag)


def backup(name, original):
    folder = BACKUPS / name
    folder.mkdir(mode=0o700)
    (folder / "production.env").write_bytes(original)
    dump = folder / "novix.dump"
    with dump.open("xb") as out:
        run("docker", "exec", "novix-postgres-1", "pg_dump", "-Fc", "-U", "novix",
            "-d", "novix", "--no-owner", "--no-acl", stdout=out)
    require(dump.stat().st_size > 1000, "Empty database backup")
    with dump.open("rb") as data:
        subprocess.run(["docker", "exec", "-i", "novix-postgres-1", "pg_restore", "--list"],
                       stdin=data, stdout=subprocess.DEVNULL, check=True, timeout=60)


def write_env(content):
    with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as stream:
        stream.write(content)
    os.replace(stream.name, ENV)


def switch(release):
    link = ROOT / ("next-" + release.name)
    link.symlink_to(release)
    link.replace(CURRENT)


def verify(release):
    def get(path):
        with urllib.request.urlopen(SITE + path, timeout=15) as response:
            return response.read()

    require(json.loads(get("/api/v1/health"))["status"] == "ok", "Health check failed")
    require(isinstance(json.loads(get("/api/v1/products?limit=1")), list), "Catalog unavailable")
    dist = release / DIST
    require(get("/") == (dist / "index.html").read_bytes(), "Unexpected homepage")
    for file in (dist / "assets").iterdir():
        if file.suffix in (".js", ".css"):
            require(get("/assets/" + file.name) == file.read_bytes(), "Asset mismatch")


def activate(old, stage, original, updated):
    change = original != updated
    try:
        if change:
            write_env(updated)
            compose(stage, "up", "-d", "--no-deps", "--no-build", "--wait", "--wait-timeout", "120", "backend")
        switch(stage)
        verify(stage)
    except BaseException:
        print("Verification failed. Restoring previous release.", flush=True)
        switch(old)
        if change:
            write_env(original)
            compose(old, "up", "-d", "--no-deps", "--no-build", "--wait", "backend")
        verify(old)
        raise


def deploy(sha):
    old = CURRENT.resolve(strict=True)
    require(old.parent == RELEASES, "Unexpected active release")
    require(shutil.disk_usage(ROOT).free > 3 * 1024**3, "Insufficient free space")
    name = f"ci-{int(time.time())}-{sha[:12]}"
    stage = RELEASES / name
    os.umask(0o022)
    with tempfile.TemporaryDirectory(dir=ROOT / "automation") as tmp:
        signal.alarm(120)
        receive(sys.stdin.buffer, stage / DIST)
        signal.alarm(0)
        source(stage, sha, Path(tmp))
    # Infrastructure and schema changes need a planned migration, never an automatic downgrade.
    manual = [COMPOSE, "backend/alembic", "backend/alembic.ini", "deploy/backend.Dockerfile"]
    require(digest_tree(old, manual) == digest_tree(stage, manual),
            "Schema or infrastructure changed. Review on host before deployment.")
    original = ENV.read_bytes()
    updated = original
    if digest_tree(old, ["backend/app", "backend/requirements.txt"]) != digest_tree(
            stage, ["backend/app", "backend/requirements.txt"]):
        print("Building backend on ARM64", flush=True)
        run("docker", "build", "-t", "novix-backend:" + name, "-f",
            stage / "deploy/backend.Dockerfile", stage / "backend", timeout=480)
        updated, count = re.subn(rb"(?m)^NOVIX_RELEASE=[^\r\n]*", b"NOVIX_RELEASE=" + name.encode(), original)
        require(count == 1, "Missing image tag")
        compose(stage, "run", "--rm", "-T", "--no-deps", "backend",
                "python", "-c", "from app.main import app", tag=name)
    compose(stage, "config", "--quiet")
    require(run("git", "ls-remote", REMOTE, "refs/heads/main", stdout=subprocess.PIPE).split()[0]
            == sha.encode(), "Newer commit detected")
    require(ENV.read_bytes() == original and CURRENT.resolve() == old, "Concurrent deployment")
    backup(name, original)
    print("Backup verified. Switching release.", flush=True)
    activate(old, stage, original, updated)
    print("Published", sha, "previous", old.name, flush=True)


if __name__ == "__main__":
    import fcntl

    sha = revision(os.environ.get("SSH_ORIGINAL_COMMAND", ""))
    # Keep container and database diagnostics in a private host log.
    with (ROOT / "automation/deploy.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with (ROOT / "automation/deploy.log").open("a") as log:
            os.dup2(log.fileno(), 2)
            signal.signal(signal.SIGHUP, signal.SIG_IGN)
            print(time.strftime("%FT%TZ", time.gmtime()), sha, file=log, flush=True)
            try:
                deploy(sha)
            except Exception as exc:
                print(str(exc) if type(exc) is RuntimeError else "Deploy failed. Check host log.", flush=True)
                raise
