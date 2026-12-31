"""Validate links, event names and automation schemas in both guides."""

import asyncio
import json
import re
import tempfile
from pathlib import Path

import yaml
from homeassistant.components.automation.config import PLATFORM_SCHEMA
from homeassistant.core import HomeAssistant

from custom_components.fra_betriebsrichtung import const


async def main():
    with tempfile.TemporaryDirectory() as folder:
        HomeAssistant(folder)
        docs = [Path("README.md"), Path("docs/Deutsch.md")]
        events = {getattr(const, k) for k in dir(const) if k.startswith("EVENT_")}
        for doc in docs:
            s = doc.read_text()
            assert events <= set(re.findall(r"fra_betriebsrichtung_\w+", s)), doc
            for href in re.findall(r"\]\(([^)]+)\)", s):
                if href.startswith("https:"):
                    continue
                rel, _, key = href.partition("#")
                dest = (doc.parent / rel).resolve() if rel else doc
                assert dest.is_file(), dest
                if key:
                    assert key in [
                        re.sub(r"[^\w -]", "", title.lower()).replace(" ", "-")
                        for title in re.findall(
                            r"^#+ (.*)$", dest.read_text(), re.MULTILINE
                        )
                    ], key
            for block in re.findall(r"```json\n(.*?)```", s, re.DOTALL):
                json.loads(block)
            checks = 0
            for block in re.findall(r"```yaml\n(.*?)```", s, re.DOTALL):
                cfg = yaml.safe_load(block)
                if "triggers" in cfg:
                    PLATFORM_SCHEMA(cfg)
                    for trigger in cfg["triggers"]:
                        if "event_type" in trigger:
                            assert trigger["event_type"] in events
                    checks += 1
            print(doc, checks, "automations, local links, events OK")


if __name__ == "__main__":
    asyncio.run(main())
