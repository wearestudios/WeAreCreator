"""Where uploads go when they are kept on a disk rather than in a bucket.

One answer for the app and for `migrate_uploads_to_s3.py`, so the script can
never copy from a directory the app does not write to.

A container's own disk is wiped on every deploy. A mounted volume is not, and
Railway names its mount path in `RAILWAY_VOLUME_MOUNT_PATH`. So attaching one
is the whole setup: with nothing else set, uploads land on it.
"""

from __future__ import annotations

import os
from pathlib import Path


def volume_path() -> Path | None:
    """The mounted volume, or None where there is not one."""
    raw = os.environ.get("RAILWAY_VOLUME_MOUNT_PATH", "").strip()
    return Path(raw) if raw else None


def upload_dirs(root: Path) -> tuple[Path, Path]:
    """The public and the private directory, which are never the same one.

    A directory named outright wins. A blank value counts as not set, because
    `UPLOAD_DIR=` is what a half-filled `.env` holds and `Path("")` is the
    working directory.
    """
    base = volume_path() or root
    public = os.environ.get("UPLOAD_DIR", "").strip()
    private = os.environ.get("PRIVATE_UPLOAD_DIR", "").strip()
    return (
        Path(public) if public else base / "uploads",
        Path(private) if private else base / "private_uploads",
    )


def on_volume(*directories: Path) -> bool:
    """Whether every one of these survives a deploy.

    Asked of the directories rather than of the volume being there: one that
    `UPLOAD_DIR` points somewhere else is still lost.
    """
    volume = volume_path()
    if volume is None:
        return False
    volume = volume.resolve()
    return all(d.resolve().is_relative_to(volume) for d in directories)
