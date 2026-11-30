from __future__ import annotations

import os
from typing import Optional

from fastapi.staticfiles import StaticFiles

from backend.settings import settings


def resolve_web_dir() -> str:
    web_dir = str(settings.web_dir)
    dist_dir = os.path.join(web_dir, "dist")
    if os.path.isfile(os.path.join(dist_dir, "index.html")):
        return dist_dir
    return web_dir


class NoCacheStaticFiles(StaticFiles):
    def lookup_path(self, path: str) -> tuple[str, Optional[os.stat_result]]:
        if path.startswith(("/", "\\")):
            return "", None
        directory = resolve_web_dir()
        joined_path = os.path.join(directory, path)
        if self.follow_symlink:
            full_path = os.path.abspath(joined_path)
            resolved_dir = os.path.abspath(directory)
        else:
            full_path = os.path.realpath(joined_path)
            resolved_dir = os.path.realpath(directory)
        try:
            if os.path.commonpath([full_path, resolved_dir]) != str(resolved_dir):
                return "", None
            return full_path, os.stat(full_path)
        except (FileNotFoundError, NotADirectoryError, ValueError):
            return "", None

    async def get_response(self, path: str, scope):
        response = await super().get_response(path, scope)
        response.headers["Cache-Control"] = "no-store"
        return response
