"""Probe the two public sources independently of offline release checks."""

import asyncio
from datetime import UTC, datetime

from aiohttp import ClientError, ClientSession, ClientTimeout

from custom_components.fra_betriebsrichtung.const import FALLBACK_URL, UMWELTHAUS_URL
from custom_components.fra_betriebsrichtung.coordinator import REQUEST_HEADERS
from custom_components.fra_betriebsrichtung.parser import (
    parse_fallback,
    parse_umwelthaus,
)


async def main() -> None:
    """Fail if a source loses the fields required for useful forecasts."""
    failures = []
    async with ClientSession(
        headers=REQUEST_HEADERS, timeout=ClientTimeout(total=25)
    ) as session:
        for url, parser in (
            (UMWELTHAUS_URL, parse_umwelthaus),
            (FALLBACK_URL, parse_fallback),
        ):
            try:
                async with session.get(url) as response:
                    response.raise_for_status()
                    html = await response.text()
                now = datetime.now(UTC)
                data = parser(html)
                data = data.usable_at(now) if data else None
                if not data or not data.forecast_slots:
                    raise ValueError("No current or future forecast")
                if parser is parse_umwelthaus and not (
                    data.current_direction and data.current_since_start
                ):
                    raise ValueError("Missing direction or start")
                previous_end = None
                for slot in data.forecast_slots:
                    bounds = slot.bounds()
                    if not bounds or (previous_end and bounds[0] < previous_end):
                        raise ValueError("Invalid or overlapping forecast")
                    previous_end = bounds[1]
                print(f"{parser.__name__} OK ({len(data.forecast_slots)} periods)")
            except (
                ClientError,
                TimeoutError,
                ValueError,
                TypeError,
                OverflowError,
            ) as exc:
                failures.append(f"{parser.__name__} failed ({type(exc).__name__})")
    if failures:
        raise SystemExit("\n".join(failures))


if __name__ == "__main__":
    asyncio.run(main())
