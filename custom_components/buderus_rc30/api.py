"""Asynchronous EMS-ESP client with explicit, serialized schedule writes."""

from __future__ import annotations

import asyncio
import json
import re
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

import aiohttp
from yarl import URL

from .const import (
    POLL_TIMEOUT,
    PROGRAM_PATH,
    REQUEST_TIMEOUT,
    SETTLE_DELAY,
    SLOT_ATTEMPTS,
    SLOT_COUNT,
    SWITCHTIME_PATH,
)


class EmsEspError(Exception):
    """Represent a sanitized API error."""


class AuthenticationError(EmsEspError):
    """Represent a rejected API key."""


class CommunicationError(EmsEspError):
    """Represent an unreachable gateway or failed request."""


class InvalidResponse(EmsEspError):
    """Represent invalid data or an unverified schedule."""


class MissingSlotValue(InvalidResponse):
    """The selected slot has not yet been published by the gateway."""


class SlotMismatch(InvalidResponse):
    """Represent a cached response for a different slot."""


def normalize_host(host: str) -> str:
    """Accept only an HTTP(S) origin, without credentials or an API path."""
    if not isinstance(host, str) or not host.strip():
        raise ValueError("Enter a hostname or HTTP(S) origin")
    value = host.strip()
    if any(char.isspace() for char in value):
        raise ValueError("Invalid hostname")
    try:
        url = URL(value if "://" in value else f"http://{value}")
        if (
            url.scheme not in ("http", "https")
            or not url.host
            or url.user is not None
            or url.password is not None
            or url.path not in ("", "/")
            or url.query_string
            or url.fragment
            or url.port is None
            or not 1 <= url.port <= 65535
        ):
            raise ValueError
        return str(url.origin())
    except (ValueError, UnicodeError) as err:
        raise ValueError("Enter a hostname or HTTP(S) origin without a path") from err


@dataclass(frozen=True)
class ScheduleSlot:
    """One physical slot; empty slots remain present in the snapshot."""

    index: int
    day: str | None = None
    time: str | None = None
    mode: str | None = None

    @property
    def occupied(self) -> bool:
        """Return whether this slot contains a switching point."""
        return self.day is not None

    def as_dict(self) -> dict[str, Any]:
        """Return JSON-compatible attributes without gateway details."""
        return {
            "slot": f"{self.index:02d}",
            "occupied": self.occupied,
            "day": self.day,
            "time": self.time,
            "mode": self.mode,
        }


@dataclass(frozen=True)
class ScheduleSnapshot:
    """A complete, validated pass over one 42-slot bank for heating circuit one."""

    slots: tuple[ScheduleSlot, ...]
    active_program: str
    fetched_at: datetime
    schedule_program: str = "own 1"

    @property
    def occupied_count(self) -> int:
        """Count occupied slots rather than assuming a fixed example count."""
        return sum(slot.occupied for slot in self.slots)


def slot_value(slot: ScheduleSlot) -> str:
    """Serialize only a validated physical slot, never arbitrary commands."""
    if not slot.occupied:
        if slot.time is not None or slot.mode is not None:
            raise ValueError("Invalid empty slot")
        value = f"{slot.index:02d} not_set"
    else:
        value = f"{slot.index:02d} {slot.day} {slot.time} {slot.mode}"
    if parse_slot(slot.index, value) != slot:
        raise ValueError("Invalid slot")
    return value


def decode_slots(raw: Any, *, require_nonempty: bool = False) -> tuple[ScheduleSlot, ...]:
    """Validate untrusted frontend and stored data independently of the card."""
    if not isinstance(raw, list) or len(raw) != SLOT_COUNT:
        raise ValueError("Exactly 42 slots are required")
    slots: dict[int, ScheduleSlot] = {}
    transitions: dict[int, str] = {}
    for item in raw:
        if not isinstance(item, dict) or set(item) != {"slot", "occupied", "day", "time", "mode"}:
            raise ValueError("Invalid slot fields")
        if not isinstance(item["slot"], str) or not re.fullmatch(r"[0-9]{2}", item["slot"]):
            raise ValueError("Invalid slot index")
        index = int(item["slot"])
        if index in slots or index >= SLOT_COUNT or type(item["occupied"]) is not bool:
            raise ValueError("Invalid slot index or occupancy")
        if not item["occupied"] and any(item[key] is not None for key in ("day", "time", "mode")):
            raise ValueError("Invalid empty slot")
        if item["occupied"] and (
            type(item["day"]) is not str
            or item["day"] not in ("mo", "tu", "we", "th", "fr", "sa", "su")
            or type(item["time"]) is not str
            or len(item["time"]) != 5
            or type(item["mode"]) is not str
            or item["mode"] not in ("on", "off")
        ):
            raise ValueError("Invalid occupied slot")
        slot = ScheduleSlot(index, item["day"], item["time"], item["mode"])
        if slot.occupied != item["occupied"]:
            raise ValueError("Inconsistent occupancy")
        slot_value(slot)
        if slot.occupied:
            hour, minute = map(int, slot.time.split(":"))
            position = (
                ("mo", "tu", "we", "th", "fr", "sa", "su").index(slot.day) * 1440
                + hour * 60
                + minute
            ) % 10080
            if position in transitions and transitions[position] != slot.mode:
                raise ValueError("Conflicting switching points")
            transitions[position] = slot.mode
        slots[index] = slot
    if require_nonempty and not transitions:
        raise ValueError("An empty program cannot be written")
    return tuple(slots[index] for index in range(SLOT_COUNT))


_SLOT_PATTERN = re.compile(
    r"(?P<index>[0-9]{2}) (?:(?P<empty>not_set)|"
    r"(?P<day>mo|tu|we|th|fr|sa|su) "
    r"(?P<hour>[0-9]{2}):(?P<minute>[0-9]{2}) (?P<mode>on|off))"
)


def parse_slot(expected: int, raw: Any) -> ScheduleSlot:
    """Reject wrong slot IDs, unsupported modes and invalid RC30 times."""
    if type(expected) is not int or not 0 <= expected < SLOT_COUNT:
        raise ValueError("Slot must be an integer between 0 and 41")
    match = _SLOT_PATTERN.fullmatch(raw) if isinstance(raw, str) else None
    if match is None:
        raise InvalidResponse("Unsupported switchtime response")
    if int(match["index"]) != expected:
        raise SlotMismatch("Gateway returned a different slot")
    if match["empty"]:
        return ScheduleSlot(expected)
    hour, minute = int(match["hour"]), int(match["minute"])
    if minute > 59 or minute % 10 or hour > 24 or (hour == 24 and minute):
        raise InvalidResponse("Invalid RC30 switching time")
    return ScheduleSlot(expected, match["day"], f"{hour:02d}:{minute:02d}", match["mode"])


class EmsEspClient:
    """Serialize complete polls and exclusive save/restore transactions."""

    def __init__(
        self,
        session: aiohttp.ClientSession,
        host: str,
        api_key: str,
        *,
        schedule_program: str = "own 1",
    ) -> None:
        """Use the caller's session and keep secrets out of representations."""
        if schedule_program not in ("own 1", "own 2"):
            raise ValueError("Unsupported schedule program")
        self.schedule_program = schedule_program
        self.switchtime_path = (
            SWITCHTIME_PATH if schedule_program == "own 1" else SWITCHTIME_PATH[:-1] + "2"
        )
        self._session = session
        self._host = normalize_host(host)
        if (
            not isinstance(api_key, str)
            or not api_key.strip()
            or any(char in api_key for char in "\r\n")
        ):
            raise ValueError("Enter a non-empty API key")
        self._api_key = api_key.strip()
        self._lock = asyncio.Lock()
        self._owner = None

    @asynccontextmanager
    async def async_transaction(self):
        """Prevent this integration's polling from interleaving with a save."""
        async with self._lock:
            self._owner = asyncio.current_task()
            try:
                yield self
            finally:
                self._owner = None

    def _require_transaction(self) -> None:
        if self._owner is not asyncio.current_task():
            raise RuntimeError("An exclusive transaction is required")

    async def _request(self, method: str, path: str, slot: int | None = None) -> Any:
        """Allow only two read endpoints and a two-digit slot selector POST."""
        if method == "POST":
            if path != self.switchtime_path or type(slot) is not int or not 0 <= slot < SLOT_COUNT:
                raise ValueError("Only read selectors for slots 00 through 41 are allowed")
            payload = {"value": f"{slot:02d}"}
        elif method == "GET" and path in (self.switchtime_path, PROGRAM_PATH) and slot is None:
            payload = None
        else:
            raise ValueError("Unsupported API operation")
        return await self._http_request(method, path, payload)

    async def _http_request(
        self, method: str, path: str, payload: dict | None, *, metadata: bool = False
    ) -> Any:
        """Keep transport errors sanitized for both reads and writes."""
        try:
            async with self._session.request(
                method,
                f"{self._host}{path}",
                headers={"Authorization": f"Bearer {self._api_key}", "Accept-Encoding": "identity"},
                json=payload,
                timeout=aiohttp.ClientTimeout(total=REQUEST_TIMEOUT),
                allow_redirects=False,
                auto_decompress=False,
            ) as response:
                if metadata and response.status == 404:
                    return None
                if response.status in (401, 403):
                    raise AuthenticationError("API key rejected")
                if not 200 <= response.status < 300:
                    raise CommunicationError(
                        f"Gateway rejected the request (HTTP {response.status})"
                    )
                if response.headers.get("Content-Encoding", "identity").lower() != "identity":
                    raise InvalidResponse("Compressed gateway responses are unsupported")
                body = bytearray()
                async for chunk in response.content.iter_chunked(4096):
                    body.extend(chunk)
                    if len(body) > 16384:
                        raise InvalidResponse("Gateway response too large")
                if method == "POST":
                    return None
                try:
                    data = json.loads(body)
                except ValueError, UnicodeError, RecursionError:
                    raise InvalidResponse("Gateway returned invalid JSON") from None
                if metadata:
                    return data
                if isinstance(data, dict):
                    data = data.get("value")
                if path == self.switchtime_path and (data is None or data == ""):
                    raise MissingSlotValue("Gateway has not published a slot value")
                if not isinstance(data, str) or not data:
                    raise InvalidResponse("Gateway response has no text value")
                return data
        except aiohttp.ClientError, TimeoutError:
            raise CommunicationError("Gateway request failed or timed out") from None

    async def _read_slot(self, index: int) -> ScheduleSlot:
        """Select a slot once and wait for a response with the matching ID."""
        try:
            await self._request("POST", self.switchtime_path, index)
        except EmsEspError as err:
            raise type(err)(f"Slot {index:02d} selector: {err}") from None
        for attempt in range(SLOT_ATTEMPTS):
            await asyncio.sleep(SETTLE_DELAY)
            try:
                raw = await self._request("GET", self.switchtime_path)
                return parse_slot(index, raw)
            except (MissingSlotValue, SlotMismatch) as err:
                if attempt == SLOT_ATTEMPTS - 1:
                    raise InvalidResponse(
                        f"Slot {index:02d} verification timed out: {err}"
                    ) from None
            except EmsEspError as err:
                raise type(err)(f"Slot {index:02d} read: {err}") from None
        raise InvalidResponse("Slot verification failed")

    async def async_read_schedule(self, *, fresh: bool = False) -> ScheduleSnapshot:
        """Publish only complete passes; never return a partial schedule."""
        async with self.async_transaction():
            return await self.async_read_locked(fresh=fresh)

    async def async_read_locked(self, *, fresh: bool = False) -> ScheduleSnapshot:
        """Force a different cached slot before a save's complete verification pass."""
        self._require_transaction()
        try:
            async with asyncio.timeout(POLL_TIMEOUT):
                program = await self._request("GET", PROGRAM_PATH)
                if len(program) > 64:
                    raise InvalidResponse("Invalid program response")
                if fresh:
                    await self._read_slot(41)
                slots = tuple([await self._read_slot(index) for index in range(SLOT_COUNT)])
                try:
                    slots = decode_slots([slot.as_dict() for slot in slots])
                except ValueError, EmsEspError:
                    raise InvalidResponse("Conflicting or incomplete schedule") from None
                if await self._request("GET", PROGRAM_PATH) != program:
                    raise InvalidResponse("Active program changed during polling")
                return ScheduleSnapshot(slots, program, datetime.now(UTC), self.schedule_program)
        except TimeoutError:
            raise CommunicationError("Schedule polling timed out") from None

    async def async_write_slot(self, slot: ScheduleSlot) -> None:
        """Send one validated slot exactly once; verification is a separate full pass."""
        self._require_transaction()
        await self._http_request("POST", self.switchtime_path, {"value": slot_value(slot)})
        # Pace bus commands without adding per-slot REST verification requests.
        await asyncio.sleep(SETTLE_DELAY)

    async def _thermostat_product_id(self) -> int:
        """Read the identity of the thermostat serving heating circuit one."""
        info = await self._http_request("GET", "/api/system/info", None, metadata=True)
        devices = info.get("devices", info.get("Devices")) if isinstance(info, dict) else None
        if not isinstance(devices, list):
            raise InvalidResponse("Gateway did not provide a device list")
        matches = [
            device.get("productID", device.get("product id"))
            for device in devices
            if isinstance(device, dict)
            and str(device.get("type", "")).lower() == "thermostat"
            and str(device.get("deviceID", device.get("device id", ""))).lower() in ("0x10", "10")
        ]
        if len(matches) != 1 or type(matches[0]) is not int:
            raise InvalidResponse("Gateway did not identify a unique thermostat at address 0x10")
        return matches[0]

    async def async_supports_own2(self) -> bool:
        """Probe cached metadata only; this does not select or write a bus slot."""
        # RC30 (67) advertises switchtime2 under the RC35 handler but has one own program.
        # Only the RC35 (86) has documented support for two independent banks here.
        if await self._thermostat_product_id() != 86:
            return False
        data = await self._http_request("GET", SWITCHTIME_PATH[:-1] + "2", None, metadata=True)
        return (
            isinstance(data, dict)
            and data.get("name") == "switchtime2"
            and data.get("circuit") == "hc1"
            and data.get("type") == "string"
            and data.get("readable") is True
            and data.get("writeable") is True
        )
