"""Exercise the actual HTTP client, parser and read-only boundary."""

import asyncio
from unittest.mock import patch

import aiohttp
import pytest
from aioresponses import aioresponses
from yarl import URL

from custom_components.buderus_rc30.api import (
    AuthenticationError,
    CommunicationError,
    EmsEspClient,
    InvalidResponse,
    SlotMismatch,
    normalize_host,
    parse_slot,
)
from custom_components.buderus_rc30.const import PROGRAM_PATH, SWITCHTIME_PATH

HOST = "http://ems-esp.example"
SWITCH = HOST + SWITCHTIME_PATH
PROGRAM = HOST + PROGRAM_PATH


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("EMS-ESP.example/", HOST),
        ("https://ems-esp.example:8443/", "https://ems-esp.example:8443"),
        ("http://[::1]:8080", "http://[::1]:8080"),
    ],
)
def test_host_normalization(value, expected):
    """Canonicalize origins for duplicate detection."""
    assert normalize_host(value) == expected


@pytest.mark.parametrize(
    "value",
    [
        "",
        "a b",
        "ftp://host",
        "http://user:secret@host",
        "host/api",
        "host?key=x",
        "host#x",
        "http://host:0",
        "http://host:65536",
    ],
)
def test_invalid_hosts(value):
    """Reject embedded secrets, paths, invalid ports and unsupported schemes."""
    with pytest.raises(ValueError):
        normalize_host(value)


@pytest.mark.parametrize("raw", ["01 mo 09:30 off", "01 su 24:00 on", "01 not_set"])
def test_parse_slot(raw):
    """Accept the observed format, end-of-day time and empty slots."""
    slot = parse_slot(1, raw)
    assert slot.index == 1
    assert slot.occupied == (raw != "01 not_set")
    assert slot.as_dict()["slot"] == "01"


@pytest.mark.parametrize(
    "raw",
    [
        None,
        {},
        "01 mo 09:35 off",
        "01 mo 24:10 on",
        "01 mo 25:00 on",
        "01 mo 09:60 on",
        "01 xx 09:30 on",
        "01 mo 09:30 T2",
        "01 mo 09:30 off\n",
        "01 not_set extra",
    ],
)
def test_reject_malformed_slots(raw):
    """Do not silently reinterpret unsupported formats or corrupt values."""
    with pytest.raises(InvalidResponse):
        parse_slot(1, raw)


def test_wrong_slot():
    """An otherwise valid cached value must not pass verification."""
    with pytest.raises(SlotMismatch):
        parse_slot(1, "00 not_set")


async def test_complete_poll_and_exact_post_payloads():
    """Read all physical slots exactly once; no schedule text may be posted."""
    with aioresponses() as responses, patch("custom_components.buderus_rc30.api.SETTLE_DELAY", 0):
        responses.get(PROGRAM, payload={"value": "own 1"}, repeat=2)
        for index in range(42):
            responses.post(SWITCH, payload={"message": "OK"})
            raw = f"{index:02d} mo 09:30 off" if index < 38 else f"{index:02d} not_set"
            responses.get(SWITCH, payload={"value": raw})
        async with aiohttp.ClientSession() as session:
            data = await EmsEspClient(session, HOST, "test-key").async_read_schedule()
        assert data.occupied_count == 38
        assert [slot.index for slot in data.slots] == list(range(42))
        assert data.active_program == "own 1"
        posts = responses.requests[("POST", URL(SWITCH))]
        assert [call.kwargs["json"] for call in posts] == [
            {"value": f"{index:02d}"} for index in range(42)
        ]
        assert all(call.kwargs["allow_redirects"] is False for call in posts)
        assert all(call.kwargs["headers"]["Authorization"] == "Bearer test-key" for call in posts)


async def test_stale_slot_is_retried_without_another_post():
    """Wait for the selected slot while bounding bus traffic."""
    with aioresponses() as responses, patch("custom_components.buderus_rc30.api.SETTLE_DELAY", 0):
        responses.post(SWITCH, status=204)
        responses.get(SWITCH, payload={"value": "00 not_set"})
        responses.get(SWITCH, payload="01 mo 09:30 off")
        async with aiohttp.ClientSession() as session:
            slot = await EmsEspClient(session, HOST, "test-key")._read_slot(1)
        assert slot.mode == "off"
        assert len(responses.requests[("POST", URL(SWITCH))]) == 1


async def test_persistently_wrong_slot_fails():
    """Never publish a previous slot under a new index."""
    with aioresponses() as responses, patch("custom_components.buderus_rc30.api.SETTLE_DELAY", 0):
        responses.post(SWITCH, status=204)
        responses.get(SWITCH, payload={"value": "00 not_set"}, repeat=True)
        async with aiohttp.ClientSession() as session:
            with pytest.raises(InvalidResponse, match="verification timed out"):
                await EmsEspClient(session, HOST, "test-key")._read_slot(1)
        assert len(responses.requests[("GET", URL(SWITCH))]) == 6


@pytest.mark.parametrize(
    ("status", "error"),
    [
        (401, AuthenticationError),
        (403, AuthenticationError),
        (500, CommunicationError),
        (302, CommunicationError),
    ],
)
async def test_http_errors_are_sanitized(status, error):
    """Reject redirects and keep server text and credentials out of exceptions."""
    with aioresponses() as responses:
        responses.get(PROGRAM, status=status, body="test-key private-host")
        async with aiohttp.ClientSession() as session:
            with pytest.raises(error) as caught:
                await EmsEspClient(session, HOST, "test-key").async_read_schedule()
        assert "test-key" not in str(caught.value)
        assert "private-host" not in str(caught.value)


@pytest.mark.parametrize(
    "body", ["not-json", "{}", "null", '{"value":12}', '""', '"' + "x" * 17000 + '"']
)
async def test_invalid_http_body(body):
    """Reject malformed, missing and oversized values."""
    with aioresponses() as responses:
        responses.get(PROGRAM, body=body)
        async with aiohttp.ClientSession() as session:
            with pytest.raises(InvalidResponse):
                await EmsEspClient(session, HOST, "test-key").async_read_schedule()


async def test_timeout_and_cancellation():
    """Convert request timeouts while allowing cancellation to propagate."""
    with aioresponses() as responses:
        responses.get(PROGRAM, exception=TimeoutError())
        responses.get(PROGRAM, exception=asyncio.CancelledError())
        async with aiohttp.ClientSession() as session:
            client = EmsEspClient(session, HOST, "test-key")
            with pytest.raises(CommunicationError):
                await client.async_read_schedule()
            with pytest.raises(asyncio.CancelledError):
                await client.async_read_schedule()


@pytest.mark.parametrize("slot", [-1, 42, True, "01 mo 09:30 on", "01 not_set"])
async def test_post_guard(slot):
    """Reject all values that could become schedule writes before any network I/O."""
    async with aiohttp.ClientSession() as session:
        client = EmsEspClient(session, HOST, "test-key")
        with pytest.raises(ValueError):
            await client._request("POST", SWITCHTIME_PATH, slot)
        with pytest.raises(ValueError):
            await client._request("POST", PROGRAM_PATH, 1)


async def test_program_change_discards_pass(snapshot):
    """A changing active program invalidates the whole pass."""
    with (
        patch.object(EmsEspClient, "_request", side_effect=["own 1", "own 2"]),
        patch.object(EmsEspClient, "_read_slot", side_effect=snapshot.slots),
    ):
        async with aiohttp.ClientSession() as session:
            with pytest.raises(InvalidResponse, match="program changed"):
                await EmsEspClient(session, HOST, "test-key").async_read_schedule()


async def test_polls_do_not_interleave(snapshot):
    """Serialize two callers over the full slot-selection sequence."""
    indexes = []

    async def read_slot(index):
        indexes.append(index)
        await asyncio.sleep(0)
        return snapshot.slots[index]

    with (
        patch.object(EmsEspClient, "_request", return_value="own 1"),
        patch.object(EmsEspClient, "_read_slot", side_effect=read_slot),
    ):
        async with aiohttp.ClientSession() as session:
            client = EmsEspClient(session, HOST, "test-key")
            await asyncio.gather(client.async_read_schedule(), client.async_read_schedule())
    assert indexes == list(range(42)) * 2


async def test_partial_pass_never_returns(snapshot):
    """A late failed slot discards the preceding successful reads."""
    with (
        patch.object(EmsEspClient, "_request", return_value="own 1"),
        patch.object(
            EmsEspClient,
            "_read_slot",
            side_effect=[*snapshot.slots[:40], CommunicationError("Lost connection")],
        ) as read,
    ):
        async with aiohttp.ClientSession() as session:
            with pytest.raises(CommunicationError):
                await EmsEspClient(session, HOST, "test-key").async_read_schedule()
    assert read.await_count == 41


async def test_entire_poll_deadline():
    """Bound the whole scan even when an operation stalls."""

    async def stalled_request(*args, **kwargs):
        await asyncio.Event().wait()

    with (
        patch("custom_components.buderus_rc30.api.POLL_TIMEOUT", 0.01),
        patch.object(EmsEspClient, "_request", side_effect=stalled_request),
    ):
        async with aiohttp.ClientSession() as session:
            with pytest.raises(CommunicationError, match="polling timed out"):
                await EmsEspClient(session, HOST, "test-key").async_read_schedule()


async def test_failed_selector_stops_before_get():
    """Do not read cached data when the gateway rejected the selector."""
    with aioresponses() as responses:
        responses.post(SWITCH, status=400)
        async with aiohttp.ClientSession() as session:
            with pytest.raises(CommunicationError):
                await EmsEspClient(session, HOST, "test-key")._read_slot(0)
        assert ("GET", URL(SWITCH)) not in responses.requests


@pytest.mark.parametrize("key", ["", " ", "test\rkey", "test\nkey"])
async def test_invalid_key(key):
    """Reject blank keys and header injection before any network I/O."""
    async with aiohttp.ClientSession() as session:
        with pytest.raises(ValueError):
            EmsEspClient(session, HOST, key)


async def test_slot_writes_require_exclusive_transaction():
    """No frontend-like caller may issue an unguarded slot mutation."""
    from custom_components.buderus_rc30.api import ScheduleSlot

    async with aiohttp.ClientSession() as session:
        client = EmsEspClient(session, HOST, "test-key")
        with pytest.raises(RuntimeError):
            await client.async_write_slot(ScheduleSlot(1, "mo", "09:30", "off"))


async def test_write_payload_is_fixed_validated_and_never_retried():
    """A write timeout is uncertain; do not repeat the POST."""
    from custom_components.buderus_rc30.api import ScheduleSlot

    async with aiohttp.ClientSession() as session:
        client = EmsEspClient(session, HOST, "test-key")
        with aioresponses() as responses:
            responses.post(SWITCH, status=200)
            responses.post(SWITCH, exception=TimeoutError())
            async with client.async_transaction():
                await client.async_write_slot(ScheduleSlot(1, "mo", "09:30", "off"))
                with pytest.raises(CommunicationError):
                    await client.async_write_slot(ScheduleSlot(2))
            requests = responses.requests[("POST", URL(SWITCH))]
            assert [request.kwargs["json"] for request in requests] == [
                {"value": "01 mo 09:30 off"},
                {"value": "02 not_set"},
            ]


async def test_fresh_save_pass_changes_cached_slot_before_complete_scan():
    """Discard a sentinel read so slot zero cannot reuse the previous write echo."""
    from unittest.mock import AsyncMock

    from custom_components.buderus_rc30.api import ScheduleSlot

    async with aiohttp.ClientSession() as session:
        client = EmsEspClient(session, HOST, "test-key")
        with (
            patch.object(client, "_request", new=AsyncMock(return_value="own 1")),
            patch.object(
                client, "_read_slot", new=AsyncMock(side_effect=lambda index: ScheduleSlot(index))
            ) as read,
        ):
            async with client.async_transaction():
                result = await client.async_read_locked(fresh=True)
            assert [call.args[0] for call in read.await_args_list] == [41, *range(42)]
            assert len(result.slots) == 42


async def test_own2_has_an_independent_42_slot_endpoint_and_never_activates_program():
    """Select, verify and mutate only bank two while own one stays active."""
    switch2 = SWITCH[:-1] + "2"
    with aioresponses() as responses, patch("custom_components.buderus_rc30.api.SETTLE_DELAY", 0):
        responses.get(PROGRAM, payload={"value": "own 1"}, repeat=2)
        for index in range(42):
            responses.post(switch2, status=204)
            responses.get(switch2, payload={"value": f"{index:02d} not_set"})
        responses.post(switch2, status=204)
        async with aiohttp.ClientSession() as session:
            client = EmsEspClient(session, HOST, "test-key", schedule_program="own 2")
            result = await client.async_read_schedule()
            async with client.async_transaction():
                await client.async_write_slot(parse_slot(0, "00 mo 06:00 on"))
        assert result.schedule_program == "own 2"
        assert result.active_program == "own 1"
        assert len(result.slots) == 42
        assert ("POST", URL(PROGRAM)) not in responses.requests
        assert ("POST", URL(SWITCH)) not in responses.requests
        assert responses.requests[("POST", URL(switch2))][-1].kwargs["json"] == {
            "value": "00 mo 06:00 on"
        }


@pytest.mark.parametrize(
    "metadata, supported",
    [
        (
            {
                "name": "switchtime2",
                "circuit": "hc1",
                "type": "string",
                "readable": True,
                "writeable": True,
            },
            True,
        ),
        (
            {
                "name": "switchtime2",
                "circuit": "hc1",
                "type": "string",
                "readable": True,
                "writeable": False,
            },
            False,
        ),
        (
            {
                "name": "switchtime1",
                "circuit": "hc1",
                "type": "string",
                "readable": True,
                "writeable": True,
            },
            False,
        ),
    ],
)
@pytest.mark.parametrize("product_id", [76, 86])
async def test_own2_detection_requires_writable_metadata_but_no_selected_value(
    metadata, supported, product_id
):
    """A metadata-only request must never select a slot or issue a bus command."""
    with aioresponses() as responses:
        responses.get(
            HOST + "/api/system/info",
            payload={
                "devices": [{"type": "thermostat", "deviceID": "0x10", "productID": product_id}]
            },
        )
        responses.get(SWITCH[:-1] + "2", payload=metadata)
        async with aiohttp.ClientSession() as session:
            assert await EmsEspClient(session, HOST, "test-key").async_supports_own2() is supported
        assert len(responses.requests) == 2
        assert all(method == "GET" for method, _ in responses.requests)


async def test_own2_missing_endpoint_is_unsupported():
    """Original RC30 variants may not expose bank two."""
    with aioresponses() as responses:
        responses.get(
            HOST + "/api/system/info",
            payload={"devices": [{"type": "thermostat", "deviceID": "0x10", "productID": 86}]},
        )
        responses.get(SWITCH[:-1] + "2", status=404)
        async with aiohttp.ClientSession() as session:
            assert not await EmsEspClient(session, HOST, "test-key").async_supports_own2()


async def test_conflicting_complete_gateway_snapshot_is_never_published(snapshot):
    """A full set of readable slots is insufficient if its transitions contradict each other."""
    slots = list(snapshot.slots)
    slots[1] = parse_slot(1, "01 mo 09:30 on")
    with (
        patch.object(EmsEspClient, "_request", return_value="own 1"),
        patch.object(EmsEspClient, "_read_slot", side_effect=slots),
    ):
        async with aiohttp.ClientSession() as session:
            with pytest.raises(InvalidResponse, match="Conflicting"):
                await EmsEspClient(session, HOST, "test-key").async_read_schedule()


async def test_response_bound_cannot_be_bypassed_by_automatic_decompression():
    """Reject compressed bodies before decoding rather than expanding them ahead of the limit."""
    with aioresponses() as responses:
        responses.get(PROGRAM, body=b"compressed", headers={"Content-Encoding": "gzip"})
        async with aiohttp.ClientSession() as session:
            with pytest.raises(InvalidResponse, match="Compressed"):
                await EmsEspClient(session, HOST, "test-key")._request("GET", PROGRAM_PATH)
        call = responses.requests[("GET", URL(PROGRAM))][0]
        assert call.kwargs["auto_decompress"] is False
        assert call.kwargs["headers"]["Accept-Encoding"] == "identity"


async def test_bank_two_waits_for_first_slot_value_without_reselecting():
    """Metadata without a value is transient; a real matching read is still required."""
    path = SWITCHTIME_PATH[:-1] + "2"
    url = HOST + path
    with aioresponses() as responses, patch("custom_components.buderus_rc30.api.SETTLE_DELAY", 0):
        responses.post(url, status=204)
        responses.get(url, payload={"name": "switchtime2", "readable": True})
        responses.get(url, payload={"value": "41 not_set"})
        async with aiohttp.ClientSession() as session:
            client = EmsEspClient(session, HOST, "test-key", schedule_program="own 2")
            assert not (await client._read_slot(41)).occupied
        assert len(responses.requests[("POST", URL(url))]) == 1
        assert len(responses.requests[("GET", URL(url))]) == 2


@pytest.mark.parametrize(
    "info",
    [
        {"devices": [{"type": "thermostat", "deviceID": "0x10", "productID": 67}]},
        {"Devices": [{"type": "Thermostat", "device id": "0x10", "product id": 67}]},
        {"devices": [{"type": "thermostat", "deviceID": "0x10", "productID": 78}]},
        {"devices": [{"type": "thermostat", "deviceID": "0x10", "productID": 158}]},
    ],
)
async def test_unconfirmed_thermostats_do_not_probe_switchtime2(info):
    """RC30 metadata can advertise a second bank that the hardware cannot serve."""
    with aioresponses() as responses:
        responses.get(HOST + "/api/system/info", payload=info)
        async with aiohttp.ClientSession() as session:
            assert not await EmsEspClient(session, HOST, "test-key").async_supports_own2()
        assert set(responses.requests) == {("GET", URL(HOST + "/api/system/info"))}
