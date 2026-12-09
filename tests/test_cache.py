"""Verify manual-only reads and durable, timestamp-preserving schedule storage."""

import asyncio
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import timedelta
from unittest.mock import AsyncMock

import pytest
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.buderus_rc30.api import AuthenticationError, CommunicationError
from custom_components.buderus_rc30.coordinator import Rc30Coordinator
from custom_components.buderus_rc30.writer import SaveError


async def test_no_scheduled_reads_even_after_multiple_days(hass, config_entry, mock_poll):
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    coordinator = config_entry.runtime_data
    assert coordinator.update_interval is None
    for hours in (1, 24, 72):
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(hours=hours))
        await hass.async_block_till_done()
    mock_poll.assert_awaited_once_with(fresh=True)


async def test_reload_uses_disk_cache_without_gateway_reads(
    hass, config_entry, mock_poll, snapshot
):
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    await hass.async_block_till_done()
    old = config_entry.runtime_data
    saved = await old.cache.async_load()
    assert saved["verified_at"] == snapshot.fetched_at.isoformat()
    assert "test-key" not in str(saved)
    mock_poll.reset_mock()
    mock_poll.side_effect = AssertionError("Restart must not query the heater")
    assert await hass.config_entries.async_reload(config_entry.entry_id)
    await hass.async_block_till_done()
    coordinator = config_entry.runtime_data
    assert coordinator is not old
    assert coordinator.data == snapshot
    assert coordinator.schedule_source == "stored"
    mock_poll.assert_not_awaited()
    entity = next(
        item.entity_id
        for item in er.async_entries_for_config_entry(er.async_get(hass), config_entry.entry_id)
        if item.unique_id.endswith("_schedule")
    )
    assert hass.states.get(entity).attributes["verified_at"] == snapshot.fetched_at.isoformat()
    assert hass.states.get(entity).attributes["automatic_polling"] is False


async def test_explicit_refresh_reads_once_and_updates_persistent_plan(
    hass, config_entry, mock_poll, snapshot
):
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    changed = replace(snapshot, active_program="own 2", fetched_at=dt_util.utcnow())
    mock_poll.reset_mock()
    mock_poll.return_value = changed
    await config_entry.runtime_data.async_refresh_schedule()
    mock_poll.assert_awaited_once_with(fresh=True)
    saved = await config_entry.runtime_data.cache.async_load()
    assert saved["active_program"] == "own 2"
    assert saved["verified_at"] == changed.fetched_at.isoformat()
    assert not config_entry.runtime_data.refreshing


@pytest.mark.parametrize("error", [CommunicationError("secret"), AuthenticationError("secret")])
async def test_failed_manual_refresh_keeps_timestamp_and_never_retries(
    hass, config_entry, mock_poll, snapshot, error
):
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    mock_poll.reset_mock()
    mock_poll.side_effect = error
    coordinator = config_entry.runtime_data
    with pytest.raises(SaveError, match="refresh_failed"):
        await coordinator.async_refresh_schedule()
    assert coordinator.data is snapshot
    assert coordinator.data.fetched_at == snapshot.fetched_at
    assert not coordinator.refreshing
    assert "secret" not in str(coordinator.refresh_error)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(days=2))
    await hass.async_block_till_done()
    mock_poll.assert_awaited_once_with(fresh=True)


@pytest.mark.parametrize("saved", [{"slots": []}, {"slots": "bad"}, "invalid"])
async def test_corrupt_cache_requires_a_real_read(hass, config_entry, saved):
    coordinator = Rc30Coordinator(hass, config_entry, AsyncMock())
    await coordinator.cache.async_save(saved)
    assert not await coordinator.async_initialize_cache()
    assert coordinator.data is None


async def test_storage_failure_preserves_verified_memory_without_faking_persistence(
    hass, config_entry, snapshot
):
    coordinator = Rc30Coordinator(hass, config_entry, AsyncMock())
    coordinator.cache.async_save = AsyncMock(side_effect=OSError("private path"))
    await coordinator.async_accept_snapshot(snapshot)
    assert coordinator.data is snapshot
    assert coordinator.cache_error


async def test_refresh_rejects_overlapping_clicks_and_live_save(hass, config_entry, mock_poll):
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    mock_poll.reset_mock()
    coordinator.writer.busy = True
    with pytest.raises(SaveError, match="busy"):
        await coordinator.async_refresh_schedule()
    coordinator.writer.busy = False
    started, release = asyncio.Event(), asyncio.Event()
    original = coordinator.data

    async def pause(**kwargs):
        started.set()
        await release.wait()
        return original

    mock_poll.side_effect = pause
    task = asyncio.create_task(coordinator.async_refresh_schedule())
    await started.wait()
    with pytest.raises(SaveError, match="busy"):
        await coordinator.async_refresh_schedule()
    release.set()
    await task
    mock_poll.assert_awaited_once_with(fresh=True)


async def test_save_readback_is_persisted_without_additional_scan(hass, config_entry, snapshot):
    target = replace(snapshot.slots[0], time="08:30")
    final = replace(snapshot, slots=(target, *snapshot.slots[1:]), fetched_at=dt_util.utcnow())

    @asynccontextmanager
    async def transaction():
        yield

    client = AsyncMock()
    client.async_transaction = transaction
    client.async_read_locked.side_effect = [snapshot, final]
    coordinator = Rc30Coordinator(hass, config_entry, client)
    await coordinator.async_accept_snapshot(snapshot)
    result = await coordinator.writer.async_save(
        "request",
        [slot.as_dict() for slot in snapshot.slots],
        [slot.as_dict() for slot in final.slots],
    )
    assert result["state"] == "succeeded"
    assert client.async_read_locked.await_count == 2
    client.async_write_slot.assert_awaited_once_with(target)
    restored = Rc30Coordinator(hass, config_entry, client)
    assert await restored.async_initialize_cache()
    assert restored.data == final
    assert client.async_read_locked.await_count == 2


def test_validation_handoff_is_single_use_key_bound_and_contains_no_raw_key(hass, snapshot):
    from custom_components.buderus_rc30.coordinator import (
        async_remember_validated_schedule,
        async_take_validated_schedule,
    )

    origin = "http://ems-esp.example"
    async_remember_validated_schedule(hass, origin, "test-key", snapshot)
    assert "test-key" not in str(hass.data["buderus_rc30_validated_schedule"])
    assert async_take_validated_schedule(hass, "http://other.example", "test-key") is None
    assert async_take_validated_schedule(hass, origin, " test-key ") is snapshot
    assert async_take_validated_schedule(hass, origin, "test-key") is None
    async_remember_validated_schedule(hass, origin, "test-key", snapshot)
    assert async_take_validated_schedule(hass, origin, "different-key") is None
    assert async_take_validated_schedule(hass, origin, "test-key") is None


def test_validation_handoff_expires_and_prunes_older_origins(hass, snapshot, monkeypatch):
    from custom_components.buderus_rc30.coordinator import (
        async_remember_validated_schedule,
        async_take_validated_schedule,
    )

    origin = "http://ems-esp.example"
    monkeypatch.setattr("custom_components.buderus_rc30.coordinator.monotonic", lambda: 0)
    async_remember_validated_schedule(hass, origin, "test-key", snapshot)
    monkeypatch.setattr("custom_components.buderus_rc30.coordinator.monotonic", lambda: 61)
    assert async_take_validated_schedule(hass, origin, "test-key") is None
    monkeypatch.setattr("custom_components.buderus_rc30.coordinator.monotonic", lambda: 100)
    async_remember_validated_schedule(hass, origin, "test-key", snapshot)
    monkeypatch.setattr("custom_components.buderus_rc30.coordinator.monotonic", lambda: 161)
    async_remember_validated_schedule(hass, "http://other.example", "test-key", snapshot)
    assert list(hass.data["buderus_rc30_validated_schedule"]) == ["http://other.example"]


async def test_program_selection_keeps_independent_caches_and_requires_explicit_capability(
    hass, config_entry, mock_poll, snapshot
):
    """The first bank-two read is cached; switching back never queries bank one again."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    first = config_entry.runtime_data
    with pytest.raises(SaveError, match="unsupported_program"):
        await first.async_select_program("own 2")
    first.client.async_supports_own2 = AsyncMock(return_value=True)
    await first.async_detect_programs()
    mock_poll.assert_awaited_once()
    assert config_entry.options["supports_own2"] is True
    second_snapshot = replace(snapshot, schedule_program="own 2", active_program="own 1")
    mock_poll.reset_mock()
    mock_poll.return_value = second_snapshot
    await first.async_select_program("own 2")
    second = config_entry.runtime_data
    assert second.schedule_program == "own 2"
    assert second.data == second_snapshot
    mock_poll.assert_awaited_once_with(fresh=True)
    assert second.cache is not first.cache
    mock_poll.reset_mock()
    mock_poll.side_effect = AssertionError("Existing bank caches must avoid bus reads")
    await second.async_select_program("own 1")
    assert config_entry.runtime_data.data == snapshot
    await config_entry.runtime_data.async_select_program("own 2")
    assert config_entry.runtime_data.data == second_snapshot
    mock_poll.assert_not_awaited()


async def test_pending_recovery_prevents_bank_selection(hass, config_entry, mock_poll):
    """An outstanding backup cannot be restored into a different schedule bank."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    coordinator.supports_own2 = True
    coordinator.writer.record["state"] = "failed"
    with pytest.raises(SaveError, match="recovery_required"):
        await coordinator.async_select_program("own 2")
    assert coordinator.schedule_program == "own 1"
    assert "schedule_program" not in config_entry.options


async def test_reload_drains_an_inflight_read_and_rejects_old_writer(hass, config_entry, mock_poll):
    """A new client cannot exist while the previous client's slot selection is running."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    old = config_entry.runtime_data
    started, release = asyncio.Event(), asyncio.Event()
    snapshot = old.data

    async def pause(**kwargs):
        started.set()
        await release.wait()
        return snapshot

    mock_poll.reset_mock()
    mock_poll.side_effect = pause
    read = asyncio.create_task(old.async_refresh_schedule())
    await started.wait()
    reload = asyncio.create_task(hass.config_entries.async_reload(config_entry.entry_id))
    for _ in range(50):
        if old.closing:
            break
        await asyncio.sleep(0)
    try:
        assert old.closing
        assert not reload.done()
        with pytest.raises(SaveError, match="busy"):
            await old.writer.async_save("stale", [], [])
        with pytest.raises(SaveError, match="busy"):
            await old.async_detect_programs()
    finally:
        release.set()
        await read
        assert await reload
    assert config_entry.runtime_data is not old
    mock_poll.assert_awaited_once_with(fresh=True)


async def test_capability_probe_is_single_flight_and_drained_on_unload(
    hass, config_entry, mock_poll
):
    """Even a metadata-only request must not outlive its entry or race selection."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    started, release = asyncio.Event(), asyncio.Event()

    async def pause():
        started.set()
        await release.wait()
        return True

    coordinator.client.async_supports_own2 = AsyncMock(side_effect=pause)
    probe = asyncio.create_task(coordinator.async_detect_programs())
    await started.wait()
    with pytest.raises(SaveError, match="busy"):
        await coordinator.async_detect_programs()
    with pytest.raises(SaveError, match="busy"):
        await coordinator.async_select_program("own 2")
    unload = asyncio.create_task(hass.config_entries.async_unload(config_entry.entry_id))
    await asyncio.sleep(0)
    assert not unload.done()
    release.set()
    await probe
    assert await unload
    coordinator.client.async_supports_own2.assert_awaited_once()


async def test_failed_program_selection_sanitizes_failure_of_both_reloads(
    hass, config_entry, mock_poll, caplog
):
    """A failed rollback reload must neither mask the stable code nor leak upstream text."""
    from unittest.mock import patch

    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    coordinator.supports_own2 = True
    mock_poll.return_value = replace(coordinator.data, schedule_program="own 2")
    original = dict(config_entry.options)
    with patch.object(hass.config_entries, "async_reload", side_effect=RuntimeError("SECRET")):
        with pytest.raises(SaveError, match="read_failed"):
            await coordinator.async_select_program("own 2")
    assert config_entry.options == original
    assert "SECRET" not in caplog.text
    assert "previous entry could not be reloaded" in caplog.text


async def test_cancelled_unload_reopens_the_entry_without_cancelling_its_read(
    hass, config_entry, mock_poll
):
    """Cancelling reload while draining must not leave the existing entry permanently closed."""
    from custom_components.buderus_rc30 import async_unload_entry

    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    snapshot = coordinator.data
    started, release = asyncio.Event(), asyncio.Event()

    async def pause(**kwargs):
        started.set()
        await release.wait()
        return snapshot

    mock_poll.side_effect = pause
    read = asyncio.create_task(coordinator.async_refresh_schedule())
    await started.wait()
    unload = asyncio.create_task(async_unload_entry(hass, config_entry))
    await asyncio.sleep(0)
    assert coordinator.closing
    unload.cancel()
    with pytest.raises(asyncio.CancelledError):
        await unload
    assert not coordinator.closing
    assert coordinator.refreshing and not read.done()
    release.set()
    await read
    assert not coordinator.refreshing


async def test_failed_bank_read_keeps_current_entry_loaded(hass, config_entry, mock_poll, caplog):
    """A missing bank-two readback does not unload or reconfigure the bank-one sensors."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    coordinator.supports_own2 = True
    mock_poll.reset_mock()
    mock_poll.side_effect = CommunicationError("Slot 41 read: HTTP 503")
    with pytest.raises(SaveError, match="bank_read_failed"):
        await coordinator.async_select_program("own 2")
    assert config_entry.runtime_data is coordinator
    assert config_entry.state.name == "LOADED"
    assert coordinator.schedule_program == "own 1"
    assert not coordinator.refreshing
    assert "schedule_program" not in config_entry.options
    assert "own 2: Slot 41 read: HTTP 503" in caplog.text
    mock_poll.assert_awaited_once_with(fresh=True)


async def test_upgrade_rechecks_legacy_own2_support_without_reading_schedule(
    hass, config_entry, mock_poll, monkeypatch
):
    """An old metadata-only positive is removed without invalidating the own-one plan."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    hass.config_entries.async_update_entry(config_entry, options={"supports_own2": True})
    mock_poll.reset_mock()
    probe = AsyncMock(return_value=False)
    monkeypatch.setattr(
        "custom_components.buderus_rc30.api.EmsEspClient.async_supports_own2", probe
    )
    assert await hass.config_entries.async_reload(config_entry.entry_id)
    coordinator = config_entry.runtime_data
    assert coordinator.supports_own2 is False
    assert coordinator.schedule_program == "own 1"
    assert config_entry.options["own2_detection_version"] == 2
    with pytest.raises(SaveError, match="unsupported_program"):
        await coordinator.async_select_program("own 2")
    probe.assert_awaited_once()
    mock_poll.assert_not_awaited()


async def test_upgrade_rechecks_previously_excluded_es73(
    hass, config_entry, mock_poll, monkeypatch
):
    """The wider allowlist must also replace an old negative detection."""
    config_entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(config_entry.entry_id)
    hass.config_entries.async_update_entry(
        config_entry, options={"supports_own2": False, "own2_model_checked": True}
    )
    mock_poll.reset_mock()
    probe = AsyncMock(return_value=True)
    monkeypatch.setattr(
        "custom_components.buderus_rc30.api.EmsEspClient.async_supports_own2", probe
    )
    assert await hass.config_entries.async_reload(config_entry.entry_id)
    assert config_entry.runtime_data.supports_own2 is True
    assert config_entry.options["own2_detection_version"] == 2
    probe.assert_awaited_once()
    mock_poll.assert_not_awaited()
