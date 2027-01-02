"""Sensor platform for FRA Betriebsrichtung."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util

from . import FraBetriebsrichtungConfigEntry
from .const import (
    ATTR_CURRENT_DURATION_MINUTES,
    ATTR_CURRENT_SINCE_START,
    ATTR_DATE,
    ATTR_DIRECTION,
    ATTR_END,
    ATTR_FROM,
    ATTR_LABEL,
    ATTR_LAST_UPDATE,
    ATTR_NEXT_SLOT,
    ATTR_NOISE_DIRECTION,
    ATTR_SLOTS,
    ATTR_SOURCE,
    ATTR_TO,
    DOMAIN,
)
from .coordinator import FraBetriebsrichtungCoordinator
from .entity import (
    configured_noise_direction,
    device_info,
    display_forecast_slot,
    first_forecast_slot,
    next_noise_slot,
    suggested_object_id,
    without_none,
)
from .metrics import exposure, upcoming
from .models import FraBetriebsrichtungData
from .parser import normalize_direction


@dataclass(frozen=True, kw_only=True)
class FraSensorEntityDescription(SensorEntityDescription):
    """Describes a FRA Betriebsrichtung sensor."""

    value_fn: Callable[[FraBetriebsrichtungData], str | None]
    attrs_fn: Callable[[FraBetriebsrichtungData], dict[str, Any]]


def _current_value(data: FraBetriebsrichtungData) -> str | None:
    return data.current_direction


def _forecast_value(data: FraBetriebsrichtungData) -> str | None:
    if data.forecast_slots:
        slot = display_forecast_slot(data, dt_util.now())
        return slot.direction if slot else None
    if direction := normalize_direction(data.forecast_summary):
        return direction
    return _short_state(data.forecast_summary)


def _current_attrs(data: FraBetriebsrichtungData) -> dict[str, Any]:
    return without_none(
        {
            **data.provenance,
            ATTR_LABEL: data.current_label,
            "observed_periods": [p.as_dict() for p in data.observed_periods],
            ATTR_CURRENT_SINCE_START: data.current_since_start,
            ATTR_CURRENT_DURATION_MINUTES: data.current_duration_minutes,
            ATTR_SOURCE: data.source,
            ATTR_LAST_UPDATE: data.last_update,
        }
    )


def _forecast_attrs(data: FraBetriebsrichtungData) -> dict[str, Any]:
    slot = first_forecast_slot(data, dt_util.now())
    return without_none(
        {
            **data.provenance,
            ATTR_NEXT_SLOT: slot.as_dict() if slot else None,
            "last_success": data.last_success,
            "verified_samples": data.verification[1],
            "matching_samples": data.verification[0],
            ATTR_SLOTS: [slot.as_dict() for slot in data.forecast_slots],
            "observed_periods": [p.as_dict() for p in data.observed_periods]
            if not data.has_current
            else None,
            ATTR_SOURCE: data.source,
            ATTR_LAST_UPDATE: data.last_update,
        }
    )


SENSORS: tuple[FraSensorEntityDescription, ...] = (
    FraSensorEntityDescription(
        key="current_direction",
        translation_key="current_direction",
        icon="mdi:airplane-takeoff",
        value_fn=_current_value,
        attrs_fn=_current_attrs,
    ),
    FraSensorEntityDescription(
        key="forecast",
        translation_key="forecast",
        icon="mdi:calendar-clock",
        value_fn=_forecast_value,
        attrs_fn=_forecast_attrs,
    ),
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FraBetriebsrichtungConfigEntry,
    async_add_entities: AddEntitiesCallback,
) -> None:
    """Set up FRA Betriebsrichtung sensors."""
    coordinator = entry.runtime_data.coordinator
    entities: list[SensorEntity] = [
        FraBetriebsrichtungSensor(
            coordinator, description, configured_noise_direction(entry)
        )
        for description in SENSORS
    ]
    entities.append(FraNextAircraftNoiseSensor(entry, coordinator))
    entities.extend(
        FraMetricSensor(entry, coordinator, key)
        for key in (
            "next_change",
            "next_quiet",
            "noise_today",
            "noise_forecast_today",
            "noise_yesterday",
            "noise_last_7_days",
            "current_duration",
            "data_source",
            "last_success",
        )
    )
    async_add_entities(entities)


class FraBetriebsrichtungSensor(
    CoordinatorEntity[FraBetriebsrichtungCoordinator],
    SensorEntity,
):
    """Representation of a FRA Betriebsrichtung sensor."""

    _attr_has_entity_name = True

    def __init__(
        self,
        coordinator: FraBetriebsrichtungCoordinator,
        description: FraSensorEntityDescription,
        noise_direction: str | None = None,
    ) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator)
        self.entity_description = description
        self._noise = noise_direction
        self._attr_unique_id = f"{DOMAIN}_{description.key}"
        self._attr_device_info = device_info()

    @property
    def suggested_object_id(self) -> str:
        """Return a stable, language-independent entity object id."""
        return suggested_object_id(self.entity_description.key)

    @property
    def available(self) -> bool:
        """Return if entity is available."""
        return super().available and self.native_value is not None

    @property
    def native_value(self) -> str | None:
        """Return the sensor state."""
        if self.coordinator.data is None:
            return None
        return self.entity_description.value_fn(self.coordinator.data)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return entity attributes."""
        if self.coordinator.data is None:
            return {}
        attrs = self.entity_description.attrs_fn(self.coordinator.data)
        if self.entity_description.key == "forecast" and self._noise:
            attrs[ATTR_NOISE_DIRECTION] = self._noise
        return attrs


def _short_state(value: str | None) -> str | None:
    if not value:
        return None
    if len(value) <= 250:
        return value
    return f"{value[:247]}..."


class FraNextAircraftNoiseSensor(
    CoordinatorEntity[FraBetriebsrichtungCoordinator],
    SensorEntity,
):
    """Sensor for the next forecast period matching the local noise direction."""

    _attr_has_entity_name = True
    _attr_device_class = SensorDeviceClass.TIMESTAMP
    entity_description = SensorEntityDescription(
        key="next_aircraft_noise",
        translation_key="next_aircraft_noise",
        icon="mdi:calendar-alert",
    )

    def __init__(
        self,
        entry: FraBetriebsrichtungConfigEntry,
        coordinator: FraBetriebsrichtungCoordinator,
    ) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator)
        self._entry = entry
        self._attr_unique_id = f"{DOMAIN}_next_aircraft_noise"
        self._attr_device_info = device_info()

    @property
    def suggested_object_id(self) -> str:
        """Return a stable, language-independent entity object id."""
        return suggested_object_id("next_aircraft_noise")

    @property
    def available(self) -> bool:
        """Return if entity is available."""
        return super().available and self.native_value is not None

    @property
    def native_value(self) -> datetime | None:
        """Return the start of the next noise forecast slot."""
        slot = next_noise_slot(
            self.coordinator.data,
            self._noise_direction,
            dt_util.now(),
        )
        if slot is None or slot.start_iso is None:
            return None
        return datetime.fromisoformat(slot.start_iso)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return entity attributes."""
        data = self.coordinator.data
        slot = next_noise_slot(data, self._noise_direction, dt_util.now())
        slot_data = slot.as_dict() if slot else {}
        single = None
        if slot and (possible := slot.bounds()):
            for phase in data.phases:
                if (
                    phase.direction == self._noise_direction
                    and (bounds := phase.bounds())
                    and bounds[0] >= possible[0]
                ):
                    single = phase.start_iso
                    break
        return without_none(
            {
                ATTR_NOISE_DIRECTION: self._noise_direction,
                "transition": slot.direction != self._noise_direction if slot else None,
                "possible_start": slot_data.get("start"),
                "single_direction_start": single,
                ATTR_DIRECTION: slot_data.get("direction"),
                ATTR_FROM: slot_data.get("from"),
                ATTR_TO: slot_data.get("to"),
                ATTR_DATE: slot_data.get("date"),
                ATTR_END: slot_data.get("end"),
                ATTR_SOURCE: data.source if data else None,
                ATTR_LAST_UPDATE: data.last_update if data else None,
            }
        )

    @property
    def _noise_direction(self) -> str:
        """Return the configured local noise direction."""
        return configured_noise_direction(self._entry)


class FraMetricSensor(CoordinatorEntity[FraBetriebsrichtungCoordinator], SensorEntity):
    """Derived metrics sharing one coordinator, with optional diagnostics."""

    _attr_has_entity_name = True

    def __init__(self, entry, coordinator, key: str) -> None:
        super().__init__(coordinator)
        self._noise = configured_noise_direction(entry)
        self._key = key
        self._attr_translation_key = key
        self._attr_unique_id = f"{DOMAIN}_{key}"
        self._attr_device_info = device_info()
        if key in ("next_change", "next_quiet", "last_success"):
            self._attr_device_class = SensorDeviceClass.TIMESTAMP
        elif key.startswith("noise_") or key == "current_duration":
            self._attr_device_class = SensorDeviceClass.DURATION
            self._attr_native_unit_of_measurement = (
                "min" if key == "current_duration" else "h"
            )
        if key in ("data_source", "last_success"):
            self._attr_entity_category = EntityCategory.DIAGNOSTIC
            self._attr_entity_registry_enabled_default = False

    @property
    def suggested_object_id(self):
        return suggested_object_id(self._key)

    @property
    def native_value(self):
        data = self.coordinator.data
        if data is None:
            return None
        now = dt_util.now()
        if self._key == "data_source":
            return data.source
        if self._key == "last_success":
            return (
                datetime.fromisoformat(data.last_success) if data.last_success else None
            )
        if self._key == "current_duration":
            if not data.current_direction or not data.current_since_start:
                return None
            return max(
                0,
                int(
                    (
                        now - datetime.fromisoformat(data.current_since_start)
                    ).total_seconds()
                    / 60
                ),
            )
        if self._key in ("next_change", "next_quiet"):
            return upcoming(data, now, self._noise, quiet=self._key == "next_quiet")
        return exposure(data, now, self._noise, self._key)[0]

    @property
    def extra_state_attributes(self):
        if self._key.startswith("noise_") and self.coordinator.data:
            return exposure(
                self.coordinator.data, dt_util.now(), self._noise, self._key
            )[1]
        return {}
