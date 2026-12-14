(function () {
    "use strict";

    const state = {
        calendar: null,
        initialized: false,
        request: null,
        events: [],
        visibleEvents: [],
        employees: [],
        externalAttendees: [],
        detailMeeting: null,
        detailExtendOptions: [],
        detailExternalAttendees: [],
        internalRosterContext: "quick",
        detailExternalRosterOpen: false,
        detailAttendeeItems: { internal: [], external: [] },
        detailAttendeeFiltered: { internal: [], external: [] },
        detailAttendeeQuery: { internal: "", external: "" },
        detailAttendeeOffset: { internal: 0, external: 0 },
        pantryPackages: [],
        pantryItems: [],
        selectedRoomId: "",
        quickBookingDates: [],
        quickIsMonthBooking: false,
        rangeStart: null,
        rangeEnd: null,
        quickOpening: false,
        quickBookingOpen: false,
        quickCloseRequested: false,
        layoutFrame: null
    };

    function isOrganizer() {
        return $("#room-schedule-v2").attr("data-employee-mode") === "true" || String(app.auth.level) === "2";
    }
    function authenticatedEmployee() {
        return state.employees.find(employee =>
            employeeId(employee) === String(app.auth.nik) || String(employee.nik) === String(app.auth.nik));
    }
    const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
    function formatShortDate(value) { return `${value.format("D")} ${SHORT_MONTHS[value.month()]} ${value.format("YYYY")}`; }
    function formatShortDateWithDay(value) { return `${value.format("dddd")}, ${formatShortDate(value)}`; }
    function esc(value) { return $("<div>").text(value == null ? "" : String(value)).html(); }
    function escAttr(value) { return esc(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
    function roomId(room) { return String(room.radid || room.id || ""); }
    function employeeId(employee) { return String(employee.id || employee.nik || ""); }
    // Start/End are the meeting schedule shown in the booking list. Prefer them so
    // Calendar V2 stays consistent with it even for legacy fast-booking rows whose
    // server_* values were timezone-shifted or saved without a valid date.
    function eventStart(item) { return moment(item.start || item.server_start); }
    function eventEnd(item) { return moment(item.end || item.server_end).add(Number(item.extended_duration || 0), "minutes"); }

    function eventVisualStatus(item, now) {
        if (Number(item.is_canceled) === 1) {
            return { name: "Cancelled", background: "#d93025", border: "#b3261e" };
        }
        if (Number(item.is_expired) === 1 || Number(item.end_early_meeting) === 1 || !eventEnd(item).isAfter(now)) {
            return { name: "Expired", background: "#9aa0a6", border: "#7d848b" };
        }
        if (eventStart(item).isSameOrBefore(now) && eventEnd(item).isAfter(now)) {
            return { name: "In progress", background: "#34a853", border: "#27833f" };
        }
        return { name: "Scheduled", background: "#1a73e8", border: "#1559b5" };
    }

    async function ensureData() {
        await Promise.all([
            Array.isArray(employeeCollection) ? Promise.resolve() : get_employees(),
            Array.isArray(buildingCollection) ? Promise.resolve() : get_buildings(),
            Array.isArray(capFacility) ? Promise.resolve() : get_facilities(),
            Array.isArray(roomCollection) ? Promise.resolve() : ensureBookingListDependenciesLoaded()
        ]);
        state.employees = Array.isArray(employeeCollection) ? employeeCollection.slice() : [];

        if (!state.employees.length && !isOrganizer()) {
            try {
                const response = await $.ajax({ url: bs + ajax.url.get_employees, data: { isLimit: true }, dataType: "json" });
                if (response.status === "success" && Array.isArray(response.collection)) mergeEmployees(response.collection);
            } catch (_) {
                // Koleksi awal tetap dapat dipakai jika pemuatan seluruh pegawai gagal.
            }
        }
        if (app.auth.nik && !state.employees.some(employee => employeeId(employee) === String(app.auth.nik) || String(employee.nik) === String(app.auth.nik))) {
            try {
                const response = await $.ajax({ url: bs + ajax.url.get_employees, data: { query: app.auth.nik, isLimit: true }, dataType: "json" });
                if (response.status === "success" && Array.isArray(response.collection)) mergeEmployees(response.collection);
            } catch (_) {
                // Daftar terbatas tetap dipakai jika data akun aktif tidak dapat dimuat.
            }
        }
    }

    function refreshPicker(selector) {
        const picker = $(selector);
        if (!$.fn.selectpicker) return;
        if (selector === "#smr-v2-quick-organizer" && isOrganizer()) {
            if (picker.data("selectpicker")) picker.selectpicker("destroy");
            return;
        }
        if (picker.data("selectpicker")) picker.selectpicker("refresh");
        else picker.selectpicker();
    }

    function useNativeSelect(selector) {
        const element = $(selector);
        if (element.data("selectpicker")) element.selectpicker("destroy");
        element.addClass("smr-native-select");
    }

    function mergeEmployees(employees) {
        (employees || []).forEach(employee => {
            const id = employeeId(employee);
            if (!id) return;
            const index = state.employees.findIndex(item => employeeId(item) === id);
            if (index < 0) state.employees.push(employee);
            else state.employees[index] = Object.assign({}, state.employees[index], employee);
        });
    }

    function appendEmployees(selector, employees) {
        const select = $(selector);
        const selected = select.val();
        (employees || []).forEach(employee => {
            const id = employeeId(employee);
            if (!id || select.find("option").filter(function () { return String(this.value) === id; }).length) return;
            const label = `${employee.name || "Employee"}${employee.nik ? " - " + employee.nik : ""}`;
            const tokens = [employee.name, employee.nik, employee.nik_display, employee.department_name, employee.company_name, employee.email].filter(Boolean).join(" ");
            select.append($("<option>", { value: id, text: label }).attr("data-tokens", tokens));
        });
        select.val(selected);
        refreshPicker(selector);
    }

    function selectedEmployee(selector) {
        const id = String($(selector).val() || "");
        return state.employees.find(employee => employeeId(employee) === id);
    }

    function internalAttendees(context) {
        const selector = context === "detail" ? "#smr-v2-detail-internal" : "#smr-v2-quick-attendees";
        const selectedIds = ($(selector).val() || []).map(String);
        return selectedIds.map(id => state.employees.find(employee => employeeId(employee) === id)).filter(Boolean);
    }

    function syncQuickOrganizerAttendee() {
        const organizerId = String($("#smr-v2-quick-organizer").val() || "");
        const attendees = $("#smr-v2-quick-attendees");
        if (!organizerId || !attendees.length) return false;
        const selectedIds = (attendees.val() || []).map(String);
        if (selectedIds.includes(organizerId)) return false;
        attendees.val([organizerId].concat(selectedIds));
        refreshPicker("#smr-v2-quick-attendees");
        return true;
    }

    function employeeInitials(employee) {
        const words = String(employee.name || "Employee").trim().split(/\s+/).filter(Boolean);
        return words.slice(0, 2).map(word => word.charAt(0)).join("").toUpperCase() || "E";
    }

    function employeeOrganization(employee) {
        return employee.organization_name || employee.organisation_name || employee.division_name || employee.organization || employee.division || "-";
    }

    function renderInternalRoster(context) {
        const rosterContext = context || state.internalRosterContext || "quick";
        const organizer = rosterContext === "quick" ? selectedEmployee("#smr-v2-quick-organizer") : null;
        const organizerId = organizer ? employeeId(organizer) : "";
        const employees = internalAttendees(rosterContext).sort((left, right) => {
            const leftIsOrganizer = employeeId(left) === organizerId ? 1 : 0;
            const rightIsOrganizer = employeeId(right) === organizerId ? 1 : 0;
            return rightIsOrganizer - leftIsOrganizer;
        });
        const count = employees.length;
        $(rosterContext === "detail" ? "#smr-v2-detail-internal-selected-count" : "#smr-v2-internal-count")
            .toggleClass("hidden", !count)
            .attr("aria-label", "View " + count + " selected internal attendee" + (count === 1 ? "" : "s"))
            .find("strong").text(count);
        $("#smr-v2-internal-roster-count").text(count);
        const list = $("#smr-v2-internal-roster-list");
        if (!count) {
            list.html('<div class="smr-internal-roster-empty">No internal attendees selected.</div>');
            return;
        }
        list.html(employees.map(employee => {
            const isMeetingOrganizer = !!organizerId && employeeId(employee) === organizerId;
            const name = employee.name || "-";
            const nik = employee.nik_display || employee.nik || "-";
            const email = employee.email || "-";
            const department = employee.department_name || "-";
            const company = employee.company_name || "-";
            return '<article class="smr-internal-roster-item' + (isMeetingOrganizer ? ' is-organizer' : '') + '">' +
                '<div class="smr-internal-roster-avatar">' + esc(employeeInitials(employee)) + '</div>' +
                '<div class="smr-internal-roster-cell smr-internal-roster-identity">' + (isMeetingOrganizer ? '<div class="smr-internal-role"><i class="material-icons">star</i>PIC / Organizer</div>' : '<small>Name / NIK / Email</small>') + '<strong title="' + escAttr(name) + '">' + esc(name) + '</strong><span title="' + escAttr(nik) + '">' + esc(nik) + '</span><span class="smr-internal-roster-email" title="' + escAttr(email) + '">' + esc(email) + '</span></div>' +
                '<div class="smr-internal-roster-cell"><small>Organization</small><span title="' + escAttr(department) + '">' + esc(department) + '</span></div>' +
                '<div class="smr-internal-roster-cell"><small>Company</small><span title="' + escAttr(company) + '">' + esc(company) + '</span></div>' +
                '<button type="button" class="smr-internal-unselect" data-employee-id="' + escAttr(employeeId(employee)) + '" title="Unselect ' + escAttr(name) + '" aria-label="Unselect ' + escAttr(name) + '"><i class="material-icons">close</i></button>' +
                '</article>';
        }).join(""));
    }

    function openInternalRoster(context) {
        const rosterContext = context === "detail" ? "detail" : "quick";
        if (!internalAttendees(rosterContext).length) return;
        state.internalRosterContext = rosterContext;
        renderInternalRoster(rosterContext);
        $("#smr-v2-internal-roster").removeClass("hidden").attr("aria-hidden", "false");
        setTimeout(() => $("#smr-v2-internal-roster .smr-internal-roster-close").focus(), 0);
    }

    function closeInternalRoster() {
        $("#smr-v2-internal-roster").addClass("hidden").attr("aria-hidden", "true");
        $(state.internalRosterContext === "detail" ? "#smr-v2-detail-internal-selected-count" : "#smr-v2-internal-count").focus();
    }

    function fillFilters() {
        const building = $("#smr-v2-building").empty().append('<option value="">All buildings</option>');
        (buildingCollection || []).forEach(x => building.append($("<option>", { value: x.id, text: x.name })));
        $("#smr-v2-person").empty().append('<option value="">All employees</option>');
        appendEmployees("#smr-v2-person", state.employees);

        $("#smr-v2-person-section").removeClass("hidden");
        ["#smr-v2-building", "#smr-v2-capacity"].forEach(useNativeSelect);
        refreshPicker("#smr-v2-person");
        refreshPicker("#smr-v2-status-filter");
        fillRoomCards();
    }

    function filtersComplete() {
        return Array.isArray(roomCollection);
    }

    function roomBuildingName(room) {
        const building = (buildingCollection || []).find(item => String(item.id) === String(room.building_id));
        return room.building_name || (building && building.name) || "Building";
    }

    function roomFacilityNames(room) {
        if (Array.isArray(room.facility_room_name) && room.facility_room_name.length) return room.facility_room_name;
        if (Array.isArray(room.facility_room_names) && room.facility_room_names.length) return room.facility_room_names;
        const ids = (room.facility_room || []).map(String);
        return (capFacility || []).filter(item => ids.includes(String(item.id))).map(item => item.name);
    }

    function filteredRooms() {
        const building = String($("#smr-v2-building").val() || "");
        const capacity = Number($("#smr-v2-capacity").val() || 0);
        return (roomCollection || []).filter(room => {
            return (!building || String(room.building_id) === building)
                && Number(room.capacity || 0) >= capacity;
        });
    }

    function fillRoomCards() {
        const previous = state.selectedRoomId;
        const ready = filtersComplete();
        const query = String($("#smr-v2-room-search").val() || "").trim().toLowerCase();
        const rooms = ready ? filteredRooms().filter(room => `${room.name || ""} ${roomBuildingName(room)} ${roomFacilityNames(room).join(" ")}`.toLowerCase().includes(query)) : [];
        state.selectedRoomId = rooms.some(room => roomId(room) === previous) ? previous : "";
        $("#smr-v2-room").val(state.selectedRoomId);
        $("#smr-v2-room-search").prop("disabled", !ready);
        $("#smr-v2-room-count").text(rooms.length);
        if (!ready) {
            $("#smr-v2-room-cards").html('<div class="smr-room-list-empty"><i class="material-icons">hourglass_empty</i> Loading rooms...</div>');
        } else if (!rooms.length) {
            $("#smr-v2-room-cards").html('<div class="smr-room-list-empty"><i class="material-icons">search_off</i> No matching rooms.</div>');
        } else {
            $("#smr-v2-room-cards").html(rooms.map(room => {
                const id = roomId(room);
                const facilityNames = roomFacilityNames(room);
                const tooltip = facilityNames.length ? facilityNames.join(", ") : "No facility information";
                return `<button type="button" class="smr-room-card${id === state.selectedRoomId ? " is-selected" : ""}" data-room-id="${esc(id)}">
                    <span class="smr-room-card-icon"><i class="material-icons">business</i></span>
                    <span class="smr-room-card-content"><strong>${esc(room.name || "Room")}</strong><small>${esc(roomBuildingName(room))}</small></span>
                    <span class="smr-room-capacity"><i class="material-icons">people_outline</i>${Number(room.capacity || 0)}</span>
                    <i class="material-icons smr-info-icon" tabindex="0" aria-label="Facilities: ${escAttr(tooltip)}" data-tooltip="Facilities: ${escAttr(tooltip)}">info_outline</i>
                </button>`;
            }).join(""));
        }
        updateSelectedRoomState();
    }

    function selectedRoom() {
        return (roomCollection || []).find(room => roomId(room) === String(state.selectedRoomId));
    }

    function normalizeClock(value, fallback) {
        const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
        if (!match) return fallback;
        const hour = Number(match[1]);
        const minute = Number(match[2]);
        if (hour > 23 || minute > 59) return fallback;
        return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
    }

    function roomPolicy(room) {
        const workTime = String((room || {}).work_time || "").split("-");
        const rawDays = Array.isArray((room || {}).work_day)
            ? room.work_day
            : String((room || {}).work_day || "").split(",");
        const advanced = Number((room || {}).is_config_setting_enable || 0) === 1;
        const minDuration = advanced ? Math.max(0, Number(room.config_min_duration || 0)) : 0;
        const maxDuration = advanced ? Math.max(0, Number(room.config_max_duration || 0)) : 0;
        const advanceDays = advanced && Number(room.config_advance_booking || 0) > 0
            ? Number(room.config_advance_booking)
            : null;

        return {
            advanced,
            workDays: rawDays.map(day => String(day || "").trim().toUpperCase()).filter(Boolean),
            workStart: normalizeClock(room && room.work_start, normalizeClock(workTime[0], "06:00:00")),
            workEnd: normalizeClock(room && room.work_end, normalizeClock(workTime[1], "23:59:00")),
            minDuration,
            maxDuration,
            advanceDays,
            defaultDuration: minDuration > 0 ? minDuration : 30
        };
    }

    function calendarDisplayEnd(clock) {
        const parts = String(clock || "23:00:00").split(":").map(Number);
        const minutes = Math.min(24 * 60, (parts[0] || 0) * 60 + (parts[1] || 0) + 30);
        if (minutes >= 24 * 60) return "24:00:00";
        return String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0") + ":00";
    }

    function policyTime(date, clock) {
        const parts = String(clock).split(":").map(Number);
        return moment(date).startOf("day").add(parts[0] || 0, "hours").add(parts[1] || 0, "minutes");
    }

    function formatDuration(minutes) {
        const value = Number(minutes || 0);
        if (value < 60) return `${value} minutes`;
        if (value % 60 === 0) return `${value / 60} hour${value === 60 ? "" : "s"}`;
        return `${Math.floor(value / 60)}h ${value % 60}m`;
    }

    function formatCompactDuration(minutes) {
        const value = Math.max(0, Number(minutes || 0));
        const hours = Math.floor(value / 60);
        const remainingMinutes = value % 60;
        if (!hours) return remainingMinutes + "m";
        return hours + "h" + (remainingMinutes ? " " + remainingMinutes + "m" : "");
    }

    function renderSelectionDuration(info) {
        if (!info || info.allDay) return;
        const duration = moment(info.end).diff(moment(info.start), "minutes");
        const label = formatCompactDuration(duration);
        requestAnimationFrame(() => {
            const mirrors = document.querySelectorAll("#smr-v2-calendar .fc-event-mirror");
            const mirror = mirrors.length ? mirrors[mirrors.length - 1] : null;
            if (!mirror) return;
            const main = mirror.querySelector(".fc-event-time") || mirror.querySelector(".fc-event-main") || mirror;
            let badge = mirror.querySelector(".smr-selection-duration");
            if (!badge) {
                badge = document.createElement("span");
                badge.className = "smr-selection-duration";
                main.appendChild(badge);
            }
            badge.textContent = "· " + label;
        });
    }

    function dateRestriction(dateValue, room) {
        if (!room) return "Select a room first.";
        const date = moment(dateValue).startOf("day");
        const today = moment().startOf("day");
        const policy = roomPolicy(room);
        if (date.isBefore(today)) return "Past dates cannot be booked.";
        if (policy.advanceDays != null && date.isAfter(today.clone().add(policy.advanceDays, "days"))) {
            return `This room can only be booked up to ${policy.advanceDays} days in advance.`;
        }
        if (!policy.workDays.includes(date.format("dddd").toUpperCase())) {
            return `${date.format("dddd")} is not configured as a working day for this room.`;
        }
        return "";
    }

    function dayHeaderRestriction(info, room) {
        if (!room) return "Select a room first.";
        if (info.view && info.view.type === "dayGridMonth") {
            const dayName = moment(info.date).format("dddd");
            return roomPolicy(room).workDays.includes(dayName.toUpperCase())
                ? ""
                : `${dayName} is not configured as a working day for this room.`;
        }
        return dateRestriction(info.date, room);
    }

    function isNonWorkingDay(dateValue, room) {
        if (!room) return false;
        const dayName = moment(dateValue).format("dddd").toUpperCase();
        return !roomPolicy(room).workDays.includes(dayName);
    }

    function selectionRestriction(startValue, endValue, room) {
        const dateReason = dateRestriction(startValue, room);
        if (dateReason) return dateReason;
        const start = moment(startValue);
        const end = moment(endValue);
        const policy = roomPolicy(room);
        if (!end.isAfter(start) || !start.isSame(end.clone().subtract(1, "millisecond"), "day")) {
            return "A meeting must start and end on the same working day.";
        }
        if (start.isBefore(moment())) return "Past time slots cannot be booked.";
        if (start.isBefore(policyTime(start, policy.workStart)) || end.isAfter(policyTime(start, policy.workEnd))) {
            return `Available booking hours are ${policy.workStart.slice(0, 5)}–${policy.workEnd.slice(0, 5)}.`;
        }
        const duration = end.diff(start, "minutes");
        if (policy.minDuration > 0 && duration < policy.minDuration) {
            return `Minimum meeting duration is ${formatDuration(policy.minDuration)}.`;
        }
        if (policy.maxDuration > 0 && duration > policy.maxDuration) {
            return `Maximum meeting duration is ${formatDuration(policy.maxDuration)}.`;
        }
        return "";
    }

    function policySummary(room) {
        if (!room) return "";
        const policy = roomPolicy(room);
        const days = policy.workDays.length ? policy.workDays.map(day => day.slice(0, 3)).join(", ") : "no working days";
        const duration = policy.advanced
            ? ` · ${policy.minDuration > 0 ? `min ${formatDuration(policy.minDuration)}` : "no minimum"}${policy.maxDuration > 0 ? ` / max ${formatDuration(policy.maxDuration)}` : " / unlimited"}`
            : "";
        const advance = policy.advanceDays != null ? ` · up to ${policy.advanceDays} days ahead` : "";
        return `${days} · ${policy.workStart.slice(0, 5)}–${policy.workEnd.slice(0, 5)}${duration}${advance}`;
    }

    function applyRoomCalendarSettings() {
        if (!state.calendar) return;
        const room = selectedRoom();
        const policy = roomPolicy(room || {});
        const dayNumbers = policy.workDays.map(day => ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"].indexOf(day)).filter(day => day >= 0);
        const startMinutes = Number(policy.workStart.slice(0, 2)) * 60 + Number(policy.workStart.slice(3, 5));
        const endMinutes = Number(policy.workEnd.slice(0, 2)) * 60 + Number(policy.workEnd.slice(3, 5));
        const slotCount = Math.max(1, Math.ceil(Math.max(30, endMinutes - startMinutes) / 30));
        const usableHeight = Math.max(500, state.calendar.el.clientHeight || window.innerHeight - 230) - 145;
        const slotHeight = Math.max(18, Math.min(42, Math.floor(usableHeight / slotCount)));
        state.calendar.el.style.setProperty("--smr-slot-height", `${slotHeight}px`);

        state.calendar.batchRendering(() => {
            state.calendar.setOption("slotMinTime", room ? policy.workStart : "06:00:00");
            state.calendar.setOption("slotMaxTime", room ? calendarDisplayEnd(policy.workEnd) : "23:30:00");
            state.calendar.setOption("scrollTime", room ? policy.workStart : "07:00:00");
            state.calendar.setOption("businessHours", room && dayNumbers.length ? {
                daysOfWeek: dayNumbers,
                startTime: policy.workStart,
                endTime: policy.workEnd
            } : false);
        });
    }

    function updateSelectedRoomState() {
        const room = selectedRoom();
        $("#smr-v2-room-required").toggleClass("hidden", !!room);
        $("#smr-v2-calendar").toggleClass("smr-calendar-disabled", !room);
        $("#smr-v2-status-filter-wrap").toggleClass("hidden", !room);
        $("#smr-v2-room-cards .smr-room-card").each(function () {
            $(this).toggleClass("is-selected", String($(this).data("roomId")) === String(state.selectedRoomId));
        });
        applyRoomCalendarSettings();
    }

    function fillQuickPeople() {
        const organizer = $("#smr-v2-quick-organizer").empty();
        const attendees = $("#smr-v2-quick-attendees").empty();
        const employeeMode = isOrganizer();
        organizer.prop("disabled", employeeMode).toggleClass("hidden", employeeMode);
        appendEmployees("#smr-v2-quick-attendees", state.employees);

        const authEmployee = authenticatedEmployee();
        const filteredEmployee = selectedEmployee("#smr-v2-person");
        const selectedOrganizer = employeeMode ? authEmployee : (filteredEmployee || authEmployee || state.employees[0]);
        appendEmployees("#smr-v2-quick-organizer", employeeMode ? [authEmployee].filter(Boolean) : state.employees);
        if (selectedOrganizer) organizer.val(employeeId(selectedOrganizer));
        $("#smr-v2-quick-organizer-locked").toggleClass("hidden", !employeeMode);
        $("#smr-v2-quick-organizer-display").val(selectedOrganizer
            ? `${selectedOrganizer.name || "Employee"}${selectedOrganizer.nik ? " - " + selectedOrganizer.nik : ""}`
            : "Employee profile not found");
        $("#smr-v2-quick-organizer-wrap").removeClass("hidden");
        refreshPicker("#smr-v2-quick-organizer");
        syncQuickOrganizerAttendee();
        renderInternalRoster("quick");
        updatePantryVisibility();
    }

    function renderExternalAttendees() {
        $("#smr-v2-external-count").text(state.externalAttendees.length);
        if (!state.externalAttendees.length) {
            $("#smr-v2-external-list").html('<div class="smr-external-empty">No external attendees added.</div>');
            return;
        }
        $("#smr-v2-external-list").html(state.externalAttendees.map((item, index) => `
            <div class="smr-external-item">
                <div class="smr-external-avatar">${esc((item.name || item.email || "?").charAt(0).toUpperCase())}</div>
                <div class="smr-external-info"><strong>${esc(item.name || item.email)}</strong><span>${esc(item.email)}${item.company ? " · " + esc(item.company) : ""}</span></div>
                <button type="button" class="smr-remove-external" data-index="${index}" title="Remove attendee"><i class="material-icons">close</i></button>
            </div>`).join(""));
    }

    function syncVisitorShareLinkMode() {
        const enabled = $("#smr-v2-external-from-vms").is(":checked");
        $("#smr-v2-external-attendee-card").toggleClass("hidden", enabled);
        if (enabled) {
            state.externalAttendees = [];
            renderExternalAttendees();
        }
    }

    function pantryDefaultQuantity() {
        const internalIds = new Set(($("#smr-v2-quick-attendees").val() || []).map(String));
        const organizerId = String($("#smr-v2-quick-organizer").val() || "");
        if (organizerId) internalIds.add(organizerId);
        return internalIds.size + state.externalAttendees.length;
    }

    async function loadPantryPackages() {
        if (!state.pantryPackages.length && typeof ensurePantryPackagesLoaded === "function") {
            await ensurePantryPackagesLoaded();
            if (typeof pantryPackagesCollection !== "undefined" && Array.isArray(pantryPackagesCollection)) {
                state.pantryPackages = pantryPackagesCollection.slice();
            }
        }
        const bookingDate = moment($("#smr-v2-quick-date").val(), "YYYY-MM-DD");
        const daysAhead = bookingDate.diff(moment().startOf("day"), "days");
        const packages = state.pantryPackages.filter(item => daysAhead >= Number((item.pantry || {}).days || 0));
        const select = $("#smr-v2-pantry-package").empty().append('<option value="">No pantry order</option>');
        packages.forEach(item => select.append($("<option>", { value: item.id, text: item.name })));
        refreshPicker("#smr-v2-pantry-package");
    }

    async function updatePantryVisibility() {
        if (!$("#smr-v2-pantry-section").length) {
            state.pantryItems = [];
            return;
        }

        const organizer = selectedEmployee("#smr-v2-quick-organizer");
        const allowed = !!(organizer && organizer.head_employee_id);
        $("#smr-v2-pantry-section").toggleClass("hidden", !allowed);
        if (!allowed) {
            state.pantryItems = [];
            $("#smr-v2-pantry-package").val("");
            $("#smr-v2-pantry-items").empty();
            return;
        }
        try {
            await loadPantryPackages();
        } catch (_) {
            $("#smr-v2-pantry-items").html('<div class="smr-pantry-empty">Pantry packages could not be loaded.</div>');
        }
    }

    function renderPantryItems() {
        const container = $("#smr-v2-pantry-items");
        if (!state.pantryItems.length) {
            container.empty();
            return;
        }
        container.html(state.pantryItems.map((item, index) => `<div class="smr-pantry-item" data-index="${index}">
            <span class="smr-pantry-item-name"><strong>${esc(item.name || "Menu")}</strong><small>${esc(item.description || "")}</small></span>
            <label>Qty<input class="form-control smr-pantry-qty" type="number" min="0" value="${Number(item.qty || 0)}" /></label>
            <label>Note<input class="form-control smr-pantry-note" type="text" value="${esc(item.note || "")}" placeholder="Optional" /></label>
        </div>`).join(""));
    }

    async function loadPantryItems(packageId) {
        state.pantryItems = [];
        renderPantryItems();
        if (!packageId) return;
        $("#smr-v2-pantry-items").html('<div class="smr-pantry-empty">Loading package items...</div>');
        try {
            const response = await $.ajax({ url: bs + ajax.url.get_pantry_details + packageId, dataType: "json" });
            if (response.status !== "success") throw new Error("Pantry package unavailable");
            const details = (((response || {}).collection || {}).detail || []);
            state.pantryItems = details.map(item => ({
                id: item.id,
                pantry_id: item.pantry_id,
                name: item.name,
                description: item.description || "",
                qty: pantryDefaultQuantity(),
                note: ""
            }));
            renderPantryItems();
        } catch (_) {
            $("#smr-v2-pantry-items").html('<div class="smr-pantry-empty">Package items could not be loaded.</div>');
        }
    }

    function clearExternalEditor() {
        $("#smr-v2-external-name,#smr-v2-external-email,#smr-v2-external-company,#smr-v2-external-position").val("");
    }

    function addExternalAttendee(showError) {
        const emailInput = $("#smr-v2-external-email");
        const email = String(emailInput.val() || "").trim().toLowerCase();
        const name = String($("#smr-v2-external-name").val() || "").trim();
        if (!email && !name) return true;
        if (!email || !emailInput[0].checkValidity()) {
            if (showError) showQuickError("Enter a valid external attendee email address.");
            emailInput.focus();
            return false;
        }
        if (state.externalAttendees.some(item => item.email.toLowerCase() === email)) {
            if (showError) showQuickError("This external attendee email has already been added.");
            emailInput.focus();
            return false;
        }
        state.externalAttendees.push({
            name: name || email.split("@")[0],
            email,
            company: String($("#smr-v2-external-company").val() || "").trim(),
            position: String($("#smr-v2-external-position").val() || "").trim()
        });
        clearExternalEditor();
        renderExternalAttendees();
        $("#smr-v2-quick-error").addClass("hidden").empty();
        return true;
    }

    function allowedRoomIds() {
        return new Set(filteredRooms().map(roomId));
    }

    function applyFilters() {
        if (!state.calendar) return;
        const ids = allowedRoomIds();
        const selectedRoomId = String(state.selectedRoomId || "");
        const query = String($("#smr-v2-search").val() || "").trim().toLowerCase();
        const selectedStatuses = new Set(($("#smr-v2-status-filter").val() || []).map(String));
        const now = moment();
        state.visibleEvents = state.events.filter(item => {
            if (!selectedRoomId || !item.room_id || String(item.room_id) !== selectedRoomId || !ids.has(String(item.room_id))) return false;
            if (!selectedStatuses.has(eventVisualStatus(item, now).name)) return false;
            return !query || `${item.title || ""} ${item.room_name || ""} ${item.pic || ""}`.toLowerCase().includes(query);
        });

        const calendarEvents = state.visibleEvents.map(item => {
            const visualStatus = eventVisualStatus(item, now);
            return {
                id: String(item.booking_id),
                title: item.title || "Meeting",
                start: eventStart(item).format("YYYY-MM-DDTHH:mm:ss"),
                end: eventEnd(item).format("YYYY-MM-DDTHH:mm:ss"),
                backgroundColor: visualStatus.background,
                borderColor: visualStatus.border,
                textColor: "#ffffff",
                editable: false,
                extendedProps: {
                    booking: item,
                    room: item.room_name || "No room",
                    visualStatus: visualStatus.name
                }
            };
        });

        state.calendar.removeAllEvents();
        state.calendar.addEventSource(calendarEvents);
        renderActiveFilters();
    }

    function renderActiveFilters() {
        const chips = [];
        [["#smr-v2-building", "Building"], ["#smr-v2-capacity", "Capacity"]].forEach(pair => {
            const element = $(pair[0]);
            if (element.val() && element.val() !== "0") chips.push(`<span class="smr-filter-chip">${pair[1]}: ${esc(element.find(":selected").text())}</span>`);
        });
        if (state.selectedRoomId) chips.push(`<span class="smr-filter-chip smr-room-chip">Room: ${esc((selectedRoom() || {}).name || "-")}</span>`);
        if (state.selectedRoomId) chips.push(`<span class="smr-filter-chip smr-policy-chip" title="Booking rules for the selected room">${esc(policySummary(selectedRoom()))}</span>`);
        if ($("#smr-v2-person").val()) chips.push(`<span class="smr-filter-chip">Organizer: ${esc($("#smr-v2-person option:selected").text())}</span>`);
        $("#smr-v2-active-filters").html(chips.join(""));
    }

    async function loadEvents() {
        if (!state.rangeStart || !state.rangeEnd) return;
        if (state.request && state.request.abort) state.request.abort();
        $("#smr-v2-loading").removeClass("hidden");
        const firstDay = moment(state.rangeStart);
        const lastDay = moment(state.rangeEnd).subtract(1, "day");
        if (lastDay.isBefore(firstDay, "day")) {
            state.events = [];
            applyFilters();
            $("#smr-v2-loading").addClass("hidden");
            state.request = null;
            return;
        }
        const data = {
            draw: 1,
            start: 0,
            length: 2000,
            booking_date: `${firstDay.format("MM/DD/YYYY")} - ${lastDay.format("MM/DD/YYYY")}`,
            booking_organizer: (selectedEmployee("#smr-v2-person") || {}).name || "",
            booking_building: (selectedRoom() || {}).building_id || 0,
            booking_room: ""
        };

        try {
            state.request = $.ajax({ url: bs + ajax.url.get_bookings, data, dataType: "json" });
            const response = await state.request;
            state.events = (((response || {}).collection || {}).data || []);
            applyFilters();
        } catch (error) {
            if (!error || error.statusText !== "abort") showNotification("alert-danger", "Schedule could not be loaded", "bottom", "left");
        } finally {
            $("#smr-v2-loading").addClass("hidden");
            state.request = null;
        }
    }

    function showEventLegacy(item) {
        if (!item) return;
        Swal.fire({
            title: item.title || "Meeting details",
            html: `<div style="text-align:left;line-height:1.8"><b>Time:</b> ${formatShortDateWithDay(eventStart(item))} ${eventStart(item).format("HH:mm")} – ${eventEnd(item).format("HH:mm")}<br><b>Room:</b> ${esc(item.room_name || "No room")}<br><b>Organizer:</b> ${esc(item.pic || "-")}</div>`,
            confirmButtonText: "Close"
        });
    }

    function meetingAttendeeLists(item) {
        const lists = (item && item.attendees_list) || {};
        return {
            internal: Array.isArray(lists.internal_attendess) ? lists.internal_attendess : (Array.isArray(lists.internal_attendees) ? lists.internal_attendees : []),
            external: Array.isArray(lists.external_attendess) ? lists.external_attendess : (Array.isArray(lists.external_attendees) ? lists.external_attendees : [])
        };
    }

    function canManageMeeting(item) {
        return String(app.auth.level) !== "2" ||
            String(app.auth.nik) === String(item.created_by || "") ||
            String(app.auth.nik) === String(item.pic_nik || "");
    }

    function myAttendanceRecord(item) {
        const nik = String((app.auth || {}).nik || "");
        if (!item || !nik) return null;
        return meetingAttendeeLists(item).internal.find(person => String(person.nik || "") === nik) || null;
    }

    function attendanceConfirmable(item, visualStatus) {
        if (!item || visualStatus !== "In progress" || Number(item.is_approve) !== 1) return false;
        const mine = myAttendanceRecord(item);
        return !!mine;
    }

    function attendeeAttendanceNote(attendee) {
        const status = Number(attendee && attendee.attendance_status);
        if (status === 1) return '<small class="smr-attendance-status is-attend">Attend</small>';
        if (status === 2) return '<small class="smr-attendance-status is-decline">Decline</small>';
        return "";
    }

    async function submitAttendance(status) {
        const item = state.detailMeeting;
        const mine = myAttendanceRecord(item);
        if (!item || !mine) return;
        const isAttend = Number(status) === 1;
        const result = await Swal.fire({
            title: isAttend ? "Note (optional)" : "Reason for not attending",
            input: "text",
            showCancelButton: true,
            confirmButtonText: isAttend ? "Confirm attendance" : "Confirm decline",
            reverseButtons: true,
            inputValidator: value => (!isAttend && !String(value || "").trim()) ? "Reason for not attending is required." : undefined
        });
        if (result.value === undefined) return;
        const buttons = $("#smr-v2-detail-attend, #smr-v2-detail-decline").prop("disabled", true);
        const form = new FormData();
        form.append("booking_id", item.booking_id);
        form.append("nik", app.auth.nik);
        form.append("status", status);
        form.append("attendance_reason", result.value || "");
        try {
            const response = await $.ajax({ type: "POST", url: bs + ajax.url.post_confirm_attendance, data: form, processData: false, contentType: false, dataType: "json" });
            if (response.status !== "success") throw new Error(response.message || response.msg || "Attendance could not be updated.");
            mine.attendance_status = status;
            mine.attendance_reason = result.value || "";
            renderMeetingAttendees(item);
            buttons.prop("disabled", false);
            showNotification("alert-success", "Your attendance has been updated.", "top", "center");
            await loadEvents();
            if (window.refreshMeetingProgressNotifications) await window.refreshMeetingProgressNotifications();
        } catch (error) {
            buttons.prop("disabled", false);
            showNotification("alert-danger", (error && error.message) || "Attendance could not be updated.", "bottom", "left");
        }
    }

    function renderMeetingAttendees(item) {
        const attendees = meetingAttendeeLists(item);
        const serverTotal = Number(item.attendees);
        const calculatedTotal = attendees.internal.length + attendees.external.length;
        const total = Number.isFinite(serverTotal) && serverTotal >= calculatedTotal ? serverTotal : calculatedTotal;
        $("#smr-v2-detail-total").text(total + " attendee" + (total === 1 ? "" : "s"));
        $("#smr-v2-detail-breakdown").text(attendees.internal.length + " internal · " + attendees.external.length + " external");
        state.detailAttendeeItems = { internal: attendees.internal, external: attendees.external };
        state.detailAttendeeFiltered = { internal: attendees.internal, external: attendees.external };
        state.detailAttendeeQuery = { internal: "", external: "" };
        state.detailAttendeeOffset = { internal: 0, external: 0 };
        $("#smr-v2-detail-internal-search,#smr-v2-detail-external-search").val("");
        $("#smr-v2-detail-internal-body,#smr-v2-detail-external-body").empty();
        $(".smr-attendee-table-scroll").scrollTop(0);
        $("#smr-v2-detail-internal-count").text(attendees.internal.length);
        $("#smr-v2-detail-external-count").text(attendees.external.length);
        appendDetailAttendeeBatch("internal");
        appendDetailAttendeeBatch("external");
    }

    function attendeeMatchesQuery(attendee, type, query) {
        if (!query) return true;
        const haystack = type === "internal"
            ? (() => { const d = internalAttendeeDetails(attendee); return [d.name, d.email, d.nikDisplay, d.organization, d.company]; })()
            : [attendee.name, attendee.email, attendee.organization_name, attendee.organization, attendee.company_name, attendee.company];
        return haystack.some(value => String(value || "").toLowerCase().includes(query));
    }

    function applyDetailAttendeeFilter(type, rawQuery) {
        const query = String(rawQuery || "").trim().toLowerCase();
        state.detailAttendeeQuery[type] = query;
        const source = state.detailAttendeeItems[type] || [];
        state.detailAttendeeFiltered[type] = query ? source.filter(attendee => attendeeMatchesQuery(attendee, type, query)) : source;
        state.detailAttendeeOffset[type] = 0;
        $(type === "internal" ? "#smr-v2-detail-internal-body" : "#smr-v2-detail-external-body").empty();
        $(type === "internal" ? "#smr-v2-detail-internal-count" : "#smr-v2-detail-external-count")
            .text(query ? state.detailAttendeeFiltered[type].length + " / " + source.length : source.length);
        appendDetailAttendeeBatch(type);
    }

    function internalAttendeeDetails(attendee) {
        const employee = state.employees.find(item =>
            (attendee.nik && String(item.nik || "") === String(attendee.nik)) ||
            (attendee.email && String(item.email || "").toLowerCase() === String(attendee.email).toLowerCase()));
        return {
            name: attendee.name || attendee.employee_name || (employee && employee.name) || "-",
            email: attendee.email || attendee.employee_email || (employee && employee.email) || "-",
            nikDisplay: attendee.nik_display || attendee.employee_nik_display || (employee && employee.nik_display) || attendee.nik || "-",
            organization: attendee.organization_name || attendee.organization || attendee.department_name || attendee.position || (employee && employeeOrganization(employee)) || "-",
            company: attendee.company_name || attendee.company || (employee && employee.company_name) || "-"
        };
    }

    function isMeetingPic(attendee, meeting) {
        if (!attendee || !meeting) return false;
        const detail = internalAttendeeDetails(attendee);
        const normalize = value => String(value || "").trim().toLowerCase();
        const attendeeNik = normalize(attendee.nik || attendee.employee_nik || attendee.employee_id);
        const picNik = normalize(meeting.pic_nik || meeting.organizer_nik || meeting.pic_employee_id);
        if (attendeeNik && picNik && attendeeNik === picNik) return true;
        const attendeeEmail = normalize(detail.email);
        const picEmail = normalize(meeting.pic_email || meeting.organizer_email);
        if (attendeeEmail && attendeeEmail !== "-" && picEmail && attendeeEmail === picEmail) return true;
        const attendeeName = normalize(detail.name);
        const picName = normalize(meeting.pic || meeting.organizer_name);
        return !!attendeeName && attendeeName !== "-" && !!picName && attendeeName === picName;
    }

    function appendDetailAttendeeBatch(type) {
        if (type !== "internal" && type !== "external") return;
        const attendees = state.detailAttendeeFiltered[type] || [];
        const body = $(type === "internal" ? "#smr-v2-detail-internal-body" : "#smr-v2-detail-external-body");
        if (!attendees.length) {
            const message = state.detailAttendeeQuery[type] ? "No attendees match your search." : "No " + type + " attendees.";
            body.html('<tr><td colspan="3" class="smr-meeting-attendee-empty">' + message + '</td></tr>');
            return;
        }
        const offset = state.detailAttendeeOffset[type];
        const batch = attendees.slice(offset, offset + 20);
        if (!batch.length) return;
        body.append(batch.map(attendee => {
            if (type === "internal") {
                const detail = internalAttendeeDetails(attendee);
                const isPic = isMeetingPic(attendee, state.detailMeeting);
                return '<tr class="' + (isPic ? 'is-meeting-pic' : '') + '">' +
                    '<td><div class="smr-attendee-primary"><span class="smr-attendee-name">' + esc(detail.name) + '</span>' + (isPic ? '<span class="smr-pic-badge">PIC</span>' : '') + '</div><small title="' + escAttr(detail.email) + '">' + esc(detail.email) + '</small>' + attendeeAttendanceNote(attendee) + '</td>' +
                    '<td title="' + escAttr(detail.nikDisplay) + '">' + esc(detail.nikDisplay) + '</td>' +
                    '<td><strong title="' + escAttr(detail.organization) + '">' + esc(detail.organization) + '</strong><small title="' + escAttr(detail.company) + '">' + esc(detail.company) + '</small></td></tr>';
            }
            const name = attendee.name || attendee.email || "-";
            const email = attendee.email || "-";
            const organization = attendee.organization_name || attendee.organization || attendee.company_name || attendee.company || "-";
            return '<tr><td title="' + escAttr(name) + '"><strong>' + esc(name) + '</strong>' + attendeeAttendanceNote(attendee) + '</td><td title="' + escAttr(email) + '">' + esc(email) + '</td><td title="' + escAttr(organization) + '">' + esc(organization) + '</td></tr>';
        }).join(""));
        state.detailAttendeeOffset[type] += batch.length;
    }

    function renderDetailPendingExternal() {
        const count = state.detailExternalAttendees.length;
        $("#smr-v2-detail-external-selected-count")
            .toggleClass("hidden", !count)
            .attr("aria-expanded", count && state.detailExternalRosterOpen ? "true" : "false")
            .attr("aria-label", "View " + count + " selected external attendee" + (count === 1 ? "" : "s"))
            .find("strong").text(count);
        $("#smr-v2-detail-pending-external").html(state.detailExternalAttendees.map((item, index) =>
            '<div class="smr-detail-pending-item">' +
                '<div class="smr-detail-pending-avatar">' + esc((item.name || item.email || "?").charAt(0).toUpperCase()) + '</div>' +
                '<div class="smr-detail-pending-info"><strong>' + esc(item.name || item.email) + '</strong><span>' + esc(item.email) + (item.company ? " · " + esc(item.company) : "") + '</span></div>' +
                '<button type="button" class="smr-detail-remove-external" data-index="' + index + '" title="Remove" aria-label="Remove attendee"><i class="material-icons">close</i></button>' +
            '</div>'
        ).join("")).toggleClass("hidden", !count || !state.detailExternalRosterOpen);
    }

    function fillDetailEmployees(item) {
        const select = $("#smr-v2-detail-internal").empty();
        appendEmployees("#smr-v2-detail-internal", state.employees);
        const registered = new Set(meetingAttendeeLists(item).internal.map(employee => String(employee.nik || employee.id || "")));
        select.find("option").each(function () {
            const employee = state.employees.find(value => employeeId(value) === String(this.value));
            $(this).prop("disabled", !!employee && (registered.has(String(employee.nik || "")) || registered.has(employeeId(employee))));
        });
        select.val([]);
        refreshPicker("#smr-v2-detail-internal");
        renderInternalRoster("detail");
    }

    function showEvent(item) {
        if (!item) return;
        const visualStyle = eventVisualStatus(item, moment());
        const visualStatus = visualStyle.name;
        const isSimpleDetail = visualStatus === "Cancelled" || visualStatus === "Expired";
        const isRunning = visualStatus === "In progress";
        state.detailMeeting = item;
        state.detailExternalAttendees = [];
        state.detailExternalRosterOpen = false;
        $("#smr-v2-meeting-detail")
            .toggleClass("is-simple", isSimpleDetail)
            .toggleClass("is-drawer", !isSimpleDetail)
            .toggleClass("is-cancelled", visualStatus === "Cancelled");
        $("#smr-v2-meeting-detail .smr-meeting-detail-header").css("background", visualStyle.background);
        $("#smr-v2-meeting-detail-kicker").text(isSimpleDetail ? visualStatus + " meeting" : visualStatus);
        $("#smr-v2-meeting-detail-title").text(item.title || "Meeting details");
        $("#smr-v2-detail-time").text(formatShortDateWithDay(eventStart(item)) + " · " + eventStart(item).format("HH:mm") + " – " + eventEnd(item).format("HH:mm"));
        $("#smr-v2-detail-room").text(item.room_name || "No room");
        $("#smr-v2-detail-organizer").text(item.pic || "-");
        renderMeetingAttendees(item);
        renderDetailPendingExternal();

        const manageable = canManageMeeting(item);
        const active = Number(item.is_canceled) !== 1 && Number(item.is_expired) !== 1 && eventEnd(item).isAfter(moment());
        const approved = Number(item.is_approve) === 1;
        const canEditScheduled = manageable && active && !isRunning && !isSimpleDetail;
        const canControlRunning = manageable && active && approved && isRunning;
        $("#smr-v2-detail-add-section").toggleClass("hidden", !canEditScheduled);
        if (canEditScheduled) fillDetailEmployees(item);
        $("#smr-v2-detail-manage-actions").toggleClass("hidden", !(canEditScheduled || canControlRunning));
        $("#smr-v2-detail-reschedule").toggleClass("hidden", !canEditScheduled);
        $("#smr-v2-detail-cancel").toggleClass("hidden", !canEditScheduled);
        $("#smr-v2-detail-extend-wrap").toggleClass("hidden", !canControlRunning);
        closeExtendMenu();
        $("#smr-v2-detail-end").toggleClass("hidden", !canControlRunning);
        const pendingAttendance = attendanceConfirmable(item, visualStatus);
        $("#smr-v2-detail-attendance-actions").toggleClass("hidden", !pendingAttendance);
        $("#smr-v2-meeting-detail").removeClass("hidden").attr("aria-hidden", "false");
        setTimeout(() => $("#smr-v2-meeting-detail .smr-meeting-detail-close").focus(), 0);
    }

    function closeMeetingDetail() {
        closeExtendMenu();
        $("#smr-v2-meeting-detail").addClass("hidden").attr("aria-hidden", "true");
        state.detailMeeting = null;
        state.detailExternalAttendees = [];
        state.detailExternalRosterOpen = false;
        state.detailAttendeeItems = { internal: [], external: [] };
        state.detailAttendeeFiltered = { internal: [], external: [] };
        state.detailAttendeeQuery = { internal: "", external: "" };
        state.detailAttendeeOffset = { internal: 0, external: 0 };
    }

    function closeExtendMenu() {
        state.detailExtendOptions = [];
        $("#smr-v2-detail-extend-menu").addClass("hidden").empty();
        $("#smr-v2-detail-extend").attr("aria-expanded", "false").prop("disabled", false)
            .find("span").text("EXTEND TIME");
    }

    function addDetailExternalAttendee() {
        const email = String($("#smr-v2-detail-external-email").val() || "").trim();
        const name = String($("#smr-v2-detail-external-name").val() || "").trim();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showNotification("alert-danger", "Enter a valid external attendee email address.", "bottom", "left");
            return;
        }
        const existing = meetingAttendeeLists(state.detailMeeting).external;
        if (existing.concat(state.detailExternalAttendees).some(item => String(item.email || "").toLowerCase() === email.toLowerCase())) {
            showNotification("alert-danger", "This external attendee is already registered.", "bottom", "left");
            return;
        }
        state.detailExternalAttendees.push({
            name: name || email,
            email,
            company: String($("#smr-v2-detail-external-company").val() || "").trim(),
            position: String($("#smr-v2-detail-external-position").val() || "").trim()
        });
        state.detailExternalRosterOpen = true;
        $("#smr-v2-detail-external-name,#smr-v2-detail-external-email,#smr-v2-detail-external-company,#smr-v2-detail-external-position").val("");
        renderDetailPendingExternal();
    }

    async function saveDetailAttendees() {
        const item = state.detailMeeting;
        if (!item) return;
        const registered = new Set(meetingAttendeeLists(item).internal.map(employee => String(employee.nik || employee.id || "")));
        const employees = ($("#smr-v2-detail-internal").val() || [])
            .map(id => state.employees.find(employee => employeeId(employee) === String(id))).filter(Boolean)
            .filter(employee => !registered.has(String(employee.nik || "")) && !registered.has(employeeId(employee)));
        if (!employees.length && !state.detailExternalAttendees.length) {
            showNotification("alert-warning", "Select at least one new attendee.", "bottom", "left");
            return;
        }
        const data = [{ name: "booking_id", value: item.booking_id }];
        employees.forEach(employee => data.push({ name: "internal_attendees[]", value: attendancePayload(employee) }));
        state.detailExternalAttendees.forEach(employee => data.push({ name: "external_attendees[]", value: JSON.stringify(employee) }));
        const button = $("#smr-v2-detail-save-attendees").prop("disabled", true);
        try {
            const response = await $.ajax({ type: "POST", url: bs + ajax.url.post_additional_attendees, data: $.param(data), dataType: "json" });
            if (response.status !== "success") throw new Error(response.msg || "Attendees could not be added.");
            showNotification("alert-success", "Attendees added successfully.", "top", "center");
            closeMeetingDetail();
            await loadEvents();
        } catch (error) {
            showNotification("alert-danger", (error && error.message) || "Attendees could not be added.", "bottom", "left");
        } finally {
            button.prop("disabled", false);
        }
    }

    async function extendDetailMeeting(event) {
        if (event) event.stopPropagation();
        const item = state.detailMeeting;
        if (!item) return;
        const menu = $("#smr-v2-detail-extend-menu");
        if (!menu.hasClass("hidden")) {
            closeExtendMenu();
            return;
        }
        const button = $("#smr-v2-detail-extend").prop("disabled", true).attr("aria-expanded", "true");
        button.find("span").text("CHECKING...");
        try {
            const response = await $.ajax({
                url: bs + ajax.url.get_check_extendmeeting_time,
                data: { booking_id: item.booking_id, time: moment().format("HH:mm:ss"), date: moment().format("YYYY-MM-DD") },
                dataType: "json"
            });
            const available = response.status === "success" && Array.isArray(response.collection) ? response.collection.filter(option => Number(option.book) === 0) : [];
            if (!available.length) {
                closeExtendMenu();
                showNotification("alert-warning", response.message || "No safe extend slot is available.", "bottom", "left");
                return;
            }
            state.detailExtendOptions = available;
            menu.html(available.map((option, index) =>
                '<button type="button" class="smr-extend-option" role="menuitem" data-index="' + index + '">' + esc(option.duration) + ' mins</button>'
            ).join("")).removeClass("hidden");
            button.prop("disabled", false).find("span").text("EXTEND TIME");
            menu.find(".smr-extend-option").first().focus();
        } catch (error) {
            closeExtendMenu();
            showNotification("alert-danger", (error && error.message) || "Meeting could not be extended.", "bottom", "left");
        }
    }

    async function submitDetailExtension(event) {
        event.stopPropagation();
        const item = state.detailMeeting;
        const optionIndex = Number($(event.currentTarget).data("index"));
        const option = state.detailExtendOptions[optionIndex];
        if (!item || !option) return;
        const confirmation = await Swal.fire({
            title: "Extend " + (item.title || "meeting") + "?",
            text: "The meeting will be extended by " + option.duration + " minutes.",
            type: "warning",
            showCancelButton: true,
            confirmButtonText: "Extend meeting"
        });
        if (!confirmation.value) return;
        const buttons = $("#smr-v2-detail-extend, .smr-extend-option").prop("disabled", true);
        $(event.currentTarget).text("Extending...");
        const form = new FormData();
        form.append("booking_id", item.booking_id);
        form.append("index", optionIndex);
        form.append("extend", option.duration);
        form.append("name", item.title || "");
        try {
            const result = await $.ajax({ type: "POST", url: bs + ajax.url.post_set_extendmeeting, data: form, processData: false, contentType: false, dataType: "json" });
            if (result.status !== "success") throw new Error(result.message || result.msg || "Meeting could not be extended.");
            showNotification("alert-success", "Meeting extended by " + option.duration + " minutes.", "top", "center");
            closeMeetingDetail();
            await loadEvents();
        } catch (error) {
            buttons.prop("disabled", false);
            closeExtendMenu();
            showNotification("alert-danger", (error && error.message) || "Meeting could not be extended.", "bottom", "left");
        }
    }

    function rescheduleDetailMeeting() {
        const item = state.detailMeeting;
        if (!item || typeof rescheduleMeeting !== "function") return;
        const rooms = Array.isArray(roomCollection) ? roomCollection : [];
        const room = rooms.find(value => String(value.id || value.radid || value.room_id) === String(item.room_id)) || {};
        const trigger = $("<button>").data({
            date: eventStart(item).format("YYYY-MM-DD"),
            booking_id: item.booking_id,
            room_name: item.room_name || "",
            room_id: item.room_id,
            start: eventStart(item).format("YYYY-MM-DD HH:mm:ss"),
            end: eventEnd(item).format("YYYY-MM-DD HH:mm:ss"),
            name: item.title || "Meeting",
            work_day: room.work_day,
            work_start: room.work_start,
            work_end: room.work_end
        });
        closeMeetingDetail();
        $("#id_mdl_reschedule").one("hidden.bs.modal", loadEvents);
        rescheduleMeeting(trigger);
    }

    async function endDetailMeeting() {
        const item = state.detailMeeting;
        if (!item) return;
        const confirmation = await Swal.fire({
            title: "End " + (item.title || "meeting") + "?",
            text: "The meeting will be ended now.",
            type: "warning",
            showCancelButton: true,
            confirmButtonText: "End meeting"
        });
        if (!confirmation.value) return;
        const form = new FormData();
        form.append("id", item.id);
        form.append("booking_id", item.booking_id);
        form.append("name", item.title || "");
        form.append("user", false);
        try {
            const response = await $.ajax({ type: "POST", url: bs + ajax.url.post_end_meeting, data: form, processData: false, contentType: false, dataType: "json" });
            if (response.status !== "success") throw new Error(response.message || "Meeting could not be ended.");
            showNotification("alert-success", "Meeting ended successfully.", "top", "center");
            closeMeetingDetail();
            await loadEvents();
        } catch (error) {
            showNotification("alert-danger", (error && error.message) || "Meeting could not be ended.", "bottom", "left");
        }
    }

    async function cancelDetailMeeting() {
        const item = state.detailMeeting;
        if (!item) return;
        const confirmation = await Swal.fire({
            title: "Cancel " + (item.title || "meeting") + "?",
            text: "This meeting will be removed from the active schedule.",
            type: "warning",
            showCancelButton: true,
            confirmButtonColor: "#d33",
            confirmButtonText: "Continue"
        });
        if (!confirmation.value) return;
        const reasonResult = await Swal.fire({
            title: "Reason for cancellation",
            input: "text",
            showCancelButton: true,
            confirmButtonText: "Cancel meeting",
            inputValidator: value => !String(value || "").trim() ? "Reason for cancellation is required." : undefined
        });
        if (!reasonResult.value) return;
        const form = new FormData();
        form.append("id", item.id);
        form.append("booking_id", item.booking_id);
        form.append("name", item.title || "");
        form.append("reason", String(reasonResult.value).trim());
        try {
            const response = await $.ajax({ type: "POST", url: bs + ajax.url.post_cancel_booking, data: form, processData: false, contentType: false, dataType: "json" });
            if (response.status !== "success") throw new Error(response.message || "Meeting could not be canceled.");
            showNotification("alert-success", "Meeting canceled successfully.", "top", "center");
            closeMeetingDetail();
            await loadEvents();
        } catch (error) {
            showNotification("alert-danger", (error && error.message) || "Meeting could not be canceled.", "bottom", "left");
        }
    }

    function normalizeSelection(startValue, endValue, allDay, room) {
        const policy = roomPolicy(room || {});
        let start = moment(startValue);
        let end = moment(endValue);
        if (allDay) {
            start = policyTime(start, policy.workStart);
            end = policyTime(start, policy.workEnd);
        } else if (!end.isAfter(start)) {
            end = start.clone().add(policy.defaultDuration, "minutes");
        }
        return { start, end };
    }

    function monthBookingRange(startValue, endExclusiveValue, room) {
        const dates = [];
        const start = moment(startValue).startOf("day");
        const endExclusive = moment(endExclusiveValue).startOf("day");
        if (!endExclusive.isAfter(start)) endExclusive.add(1, "day");
        for (let cursor = start.clone(); cursor.isBefore(endExclusive); cursor.add(1, "day")) {
            const reason = dateRestriction(cursor, room);
            if (reason) return { dates: [], error: `${formatShortDate(cursor)}: ${reason}` };
            dates.push(cursor.format("YYYY-MM-DD"));
        }
        return { dates, error: dates.length ? "" : "Select at least one booking date." };
    }

    function monthRangeRestriction(startValue, endValue, room) {
        const range = monthBookingRange(startValue, endValue, room);
        if (range.error) return range.error;
        const policy = roomPolicy(room);
        const firstStart = policyTime(moment(range.dates[0], "YYYY-MM-DD"), policy.workStart);
        if (firstStart.isBefore(moment())) return "A full working-day booking cannot start in the past.";
        return "";
    }

    function closeTimePicker() {
        $("#smr-v2-time-picker").addClass("hidden").attr("aria-hidden", "true");
        $("#smr-v2-time-picker-back").addClass("hidden");
    }

    function getBusyRangesForDate(room, date) {
        const dayStart = date.clone();
        const dayEnd = date.clone().add(1, "day");
        return state.visibleEvents
            .filter(item => String(item.room_id) === roomId(room))
            .map(item => ({ start: eventStart(item), end: eventEnd(item) }))
            .filter(range => range.start.isBefore(dayEnd) && range.end.isAfter(dayStart));
    }

    function scrollTimePickerToRow(list, row) {
        setTimeout(() => {
            const target = row && row.length ? row : list.find(".smr-time-slot:not(.is-disabled)").first();
            if (target && target.length) list.scrollTop(Math.max(0, target.position().top + list.scrollTop() - 12));
        }, 30);
    }

    function renderTimePickerStartStep(room, date) {
        const policy = roomPolicy(room);
        const workStartMinutes = Number(policy.workStart.slice(0, 2)) * 60 + Number(policy.workStart.slice(3, 5));
        const workEndMinutes = Number(policy.workEnd.slice(0, 2)) * 60 + Number(policy.workEnd.slice(3, 5));
        const now = moment();
        const busyRanges = getBusyRangesForDate(room, date);
        const minDuration = policy.minDuration > 0 ? policy.minDuration : 30;

        const list = $("#smr-v2-time-picker-list").empty();
        const isToday = date.isSame(now, "day");
        const nowMinutes = now.hours() * 60 + now.minutes();
        let nowRow = null;

        for (let minutes = workStartMinutes; minutes < workEndMinutes; minutes += 30) {
            const slotStart = date.clone().add(minutes, "minutes");
            const minimumEnd = slotStart.clone().add(minDuration, "minutes");
            const isPast = slotStart.isBefore(now);
            const busy = busyRanges.find(range => slotStart.isBefore(range.end) && minimumEnd.isAfter(range.start));
            const disabled = isPast || !!busy || minimumEnd.diff(date, "minutes") > workEndMinutes;
            const isNow = isToday && nowMinutes >= minutes && nowMinutes < minutes + 30;

            const row = $("<button>", { type: "button", class: "smr-time-slot" + (disabled ? " is-disabled" : "") + (isNow ? " is-now" : "") });
            row.append($("<span>", { class: "smr-time-slot-label", text: slotStart.format("HH:mm") }));
            if (busy) row.append($("<span>", { class: "smr-time-slot-note", text: "Booked" }));
            else if (isPast) row.append($("<span>", { class: "smr-time-slot-note", text: "Past" }));

            if (!disabled) {
                row.on("click", () => renderTimePickerEndStep(room, date, slotStart));
            }

            if (isNow) nowRow = row;
            list.append(row);
        }

        $("#smr-v2-time-picker-step-label").text("Pick a start time");
        $("#smr-v2-time-picker-title").text(formatShortDateWithDay(date));
        $("#smr-v2-time-picker-back").addClass("hidden");
        scrollTimePickerToRow(list, nowRow);
    }

    function renderTimePickerEndStep(room, date, start) {
        const policy = roomPolicy(room);
        const workEndMinutes = Number(policy.workEnd.slice(0, 2)) * 60 + Number(policy.workEnd.slice(3, 5));
        const minDuration = policy.minDuration > 0 ? policy.minDuration : 30;
        const maxDuration = policy.maxDuration > 0 ? policy.maxDuration : null;
        const busyRanges = getBusyRangesForDate(room, date);

        const blockingStart = busyRanges
            .map(range => range.start)
            .filter(value => value.isAfter(start))
            .sort((a, b) => a.valueOf() - b.valueOf())[0];

        let hardEndMinutes = workEndMinutes;
        if (blockingStart) hardEndMinutes = Math.min(hardEndMinutes, blockingStart.diff(date, "minutes"));
        if (maxDuration) hardEndMinutes = Math.min(hardEndMinutes, start.diff(date, "minutes") + maxDuration);

        const list = $("#smr-v2-time-picker-list").empty();
        let firstEnabledRow = null;

        for (let end = start.clone().add(minDuration, "minutes"); end.diff(date, "minutes") <= hardEndMinutes; end.add(30, "minutes")) {
            const endValue = end.clone();
            const row = $("<button>", { type: "button", class: "smr-time-slot" });
            row.append($("<span>", { class: "smr-time-slot-label", text: endValue.format("HH:mm") }));
            row.append($("<span>", { class: "smr-time-slot-note", text: formatCompactDuration(endValue.diff(start, "minutes")) }));
            row.on("click", () => {
                closeTimePicker();
                openQuickBooking(start, endValue, false);
            });
            if (!firstEnabledRow) firstEnabledRow = row;
            list.append(row);
        }

        if (!list.children().length) {
            list.append($("<div>", { class: "smr-time-picker-empty", text: "No available end time — try a different start." }));
        }

        $("#smr-v2-time-picker-step-label").text(`Pick an end time · starts ${start.format("HH:mm")}`);
        $("#smr-v2-time-picker-title").text(formatShortDateWithDay(date));
        $("#smr-v2-time-picker-back").removeClass("hidden").off("click").on("click", () => renderTimePickerStartStep(room, date));
        scrollTimePickerToRow(list, firstEnabledRow);
    }

    function openTimePickerForDate(dateValue) {
        const room = selectedRoom();
        if (!room) {
            Swal.fire("Select a room", "Select one room card first to view its schedule and create a booking.", "info");
            return;
        }

        const date = moment(dateValue).startOf("day");
        const restriction = dateRestriction(date, room);
        if (restriction) {
            Swal.fire("Booking unavailable", restriction, "warning");
            return;
        }

        renderTimePickerStartStep(room, date);
        $("#smr-v2-time-picker").removeClass("hidden").attr("aria-hidden", "false");
    }

    function openQuickBooking(startValue, endValue, allDay) {
        if (state.quickOpening) return;
        const room = selectedRoom();
        if (!room) {
            Swal.fire("Select a room", "Select one room card first to view its schedule and create a booking.", "info");
            return;
        }
        state.quickOpening = true;
        setTimeout(() => { state.quickOpening = false; }, 250);
        const monthRange = allDay ? monthBookingRange(startValue, endValue, room) : null;
        const monthError = allDay ? monthRangeRestriction(startValue, endValue, room) : "";
        const selection = normalizeSelection(startValue, endValue, allDay, room);
        const durationLabel = formatCompactDuration(selection.end.diff(selection.start, "minutes"));
        const restriction = allDay ? monthError : selectionRestriction(selection.start, selection.end, room);
        if (restriction) {
            state.calendar.unselect();
            const warningTitle = restriction.indexOf("Minimum meeting duration") === 0
                ? "Meeting duration is too short"
                : (restriction.indexOf("Maximum meeting duration") === 0 ? "Meeting duration is too long" : "Booking unavailable");
            Swal.fire(warningTitle, restriction, "warning");
            return;
        }

        const form = $("#smr-v2-quick-form")[0];
        form.reset();
        $("#smr-v2-external-attendee-card").removeClass("hidden");
        state.externalAttendees = [];
        state.pantryItems = [];
        state.quickIsMonthBooking = !!allDay;
        state.quickBookingDates = allDay ? monthRange.dates.slice() : [selection.start.format("YYYY-MM-DD")];
        renderExternalAttendees();
        $("#smr-v2-quick-date").val(selection.start.format("YYYY-MM-DD"));
        $("#smr-v2-quick-start").val(selection.start.format("HH:mm"));
        $("#smr-v2-quick-end").val(selection.end.format("HH:mm"));
        const lastBookingDate = moment(state.quickBookingDates[state.quickBookingDates.length - 1], "YYYY-MM-DD");
        const dateLabel = state.quickBookingDates.length > 1
            ? `${formatShortDate(selection.start)} – ${formatShortDate(lastBookingDate)} (${state.quickBookingDates.length} days)`
            : formatShortDateWithDay(selection.start);
        $("#smr-v2-quick-summary").text(`${dateLabel} · ${selection.start.format("HH:mm")}–${selection.end.format("HH:mm")} · ${durationLabel}`);
        $("#smr-v2-selected-room-name").text(room.name || "Room");
        $("#smr-v2-selected-room-meta").text(`${roomBuildingName(room)} · ${room.capacity || 0} seats`);
        $("#smr-v2-selected-date").text(dateLabel);
        $("#smr-v2-selected-time").text(`${selection.start.format("HH:mm")} – ${selection.end.format("HH:mm")} · ${durationLabel}`);
        $("#smr-v2-quick-room").empty().append($("<option>", { value: roomId(room), text: room.name })).val(roomId(room));
        $("#smr-v2-quick-error").addClass("hidden").empty();
        fillQuickPeople();
        $("#smr-v2-quick-booking").modal({ backdrop: "static", keyboard: false });
        loadAvailableRooms();
        setTimeout(() => $("#smr-v2-quick-subject").focus(), 300);
    }

    async function loadAvailableRooms() {
        const room = selectedRoom();
        const roomSelect = $("#smr-v2-quick-room");
        const status = $("#smr-v2-room-availability").removeClass("is-available is-unavailable").text("Checking availability...");
        if (!room) {
            roomSelect.empty();
            status.addClass("is-unavailable").text("No room selected.");
            return;
        }
        roomSelect.empty().append($("<option>", { value: roomId(room), text: room.name })).val(roomId(room));
        const date = $("#smr-v2-quick-date").val();
        const start = $("#smr-v2-quick-start").val();
        const end = $("#smr-v2-quick-end").val();
        if (!date || !start || !end || moment(`${date} ${end}`).isSameOrBefore(moment(`${date} ${start}`))) {
            roomSelect.val("");
            status.addClass("is-unavailable").text("Check the booking date and time.");
            return;
        }
        const policyError = state.quickIsMonthBooking ? "" : selectionRestriction(moment(`${date} ${start}`), moment(`${date} ${end}`), room);
        if (policyError) {
            roomSelect.val("");
            status.addClass("is-unavailable").text(policyError);
            return;
        }

        roomSelect.val("");
        try {
            const unavailableDates = [];
            const bookingDates = state.quickBookingDates.length ? state.quickBookingDates : [date];
            for (let index = 0; index < bookingDates.length; index += 1) {
                const bookingDate = bookingDates[index];
                status.text(`Checking room availability ${index + 1}/${bookingDates.length}...`);
                const response = await $.ajax({
                    url: bs + ajax.url.get_available_rooms,
                    data: {
                        book_filter_room_category: "room",
                        book_filter_date: bookingDate,
                        book_filter_date_until: bookingDate,
                        book_filter_location: $("#smr-v2-building").val() || 0,
                        book_filter_time_from: start,
                        book_filter_time_until: end
                    },
                    dataType: "json"
                });
                if (!(response.collection || []).some(item => roomId(item) === roomId(room))) unavailableDates.push(bookingDate);
            }
            const selectedIsAvailable = unavailableDates.length === 0;
            roomSelect.val(selectedIsAvailable ? roomId(room) : "");
            status.toggleClass("is-available", selectedIsAvailable).toggleClass("is-unavailable", !selectedIsAvailable)
                .text(selectedIsAvailable
                    ? `Available for all ${bookingDates.length} selected day${bookingDates.length === 1 ? "" : "s"}`
                    : `Unavailable on ${unavailableDates.map(value => moment(value).format("D MMM")).join(", ")}`);
        } catch (_) {
            roomSelect.val("");
            status.addClass("is-unavailable").text("Room availability could not be checked.");
        }
    }

    function attendancePayload(employee) {
        return JSON.stringify({
            id: employee.id,
            nik: employee.nik,
            company: employee.company_name || "",
            email: employee.email || "",
            name: employee.name || "",
            position: employee.department_name || "",
            is_vip: Number(employee.is_vip || 0)
        });
    }

    async function submitQuickBooking(event) {
        event.preventDefault();
        const form = event.currentTarget;
        if (!$("#smr-v2-quick-room").val()) return showQuickError("The room is unavailable at the selected time.");
        if (!form.reportValidity()) return;
        if (!addExternalAttendee(true)) return;
        const date = $("#smr-v2-quick-date").val();
        const start = $("#smr-v2-quick-start").val();
        const end = $("#smr-v2-quick-end").val();
        const organizerId = $("#smr-v2-quick-organizer").val();
        const organizer = isOrganizer()
            ? authenticatedEmployee()
            : state.employees.find(x => employeeId(x) === String(organizerId));
        if (!organizer) return showQuickError("Select an organizer.");
        if (isOrganizer()) {
            $("#smr-v2-quick-organizer").val(employeeId(organizer));
            refreshPicker("#smr-v2-quick-organizer");
        }
        syncQuickOrganizerAttendee();
        if (moment(`${date} ${end}`).isSameOrBefore(moment(`${date} ${start}`))) return showQuickError("End time must be later than start time.");
        if (moment(`${date} ${start}`).isBefore(moment())) return showQuickError("Booking time cannot be in the past.");
        const policyError = state.quickIsMonthBooking
            ? monthRangeRestriction(
                moment(state.quickBookingDates[0], "YYYY-MM-DD"),
                moment(state.quickBookingDates[state.quickBookingDates.length - 1], "YYYY-MM-DD").add(1, "day"),
                selectedRoom())
            : selectionRestriction(moment(`${date} ${start}`), moment(`${date} ${end}`), selectedRoom());
        if (policyError) return showQuickError(policyError);

        const data = [
            { name: "booking_type", value: "general" },
            { name: "room_id", value: $("#smr-v2-quick-room").val() },
            { name: "title", value: $("#smr-v2-quick-subject").val().trim() },
            { name: "start", value: start },
            { name: "end", value: end },
            { name: "pic", value: organizer.id },
            { name: "alocation_id", value: organizer.department_id || "" },
            { name: "alocation_name", value: organizer.department_name || "" },
            { name: "note", value: $("#smr-v2-quick-note").val() || "" },
            { name: "external_link", value: $("#smr-v2-quick-link").val() || "" },
            { name: "is_private", value: $("#smr-v2-quick-private").is(":checked") ? "on" : "" },
            { name: "device", value: "web" }
        ];
        data.push({ name: "visitor_share_link", value: $("#smr-v2-external-from-vms").is(":checked") ? "on" : "" });
        data.push({ name: "vms_form_required", value: $("#smr-v2-vms-required").is(":checked") ? "on" : "" });
        ($("#smr-v2-quick-attendees").val() || []).forEach(id => {
            const employee = state.employees.find(x => employeeId(x) === String(id));
            if (employee) data.push({ name: "internal_attendees[]", value: attendancePayload(employee) });
        });
        if (!$("#smr-v2-external-from-vms").is(":checked")) {
            state.externalAttendees.forEach(item => {
                data.push({ name: "external_attendees[]", value: JSON.stringify(item) });
            });
        }
        const pantryPackage = $("#smr-v2-pantry-package").val();
        if (!$("#smr-v2-pantry-section").hasClass("hidden") && pantryPackage) {
            data.push({ name: "meeting_category", value: pantryPackage });
            state.pantryItems.forEach(item => data.push({ name: "menu_items[]", value: JSON.stringify({
                menu_id: item.id,
                pantry_id: item.pantry_id,
                qty: Number(item.qty || 0),
                note: item.note || ""
            }) }));
        }

        const bookingDates = state.quickBookingDates.length ? state.quickBookingDates.slice() : [date];
        const button = $("#smr-v2-quick-submit").prop("disabled", true);
        const originalButtonHtml = button.html();
        try {
            const failures = [];
            let successCount = 0;
            for (let index = 0; index < bookingDates.length; index += 1) {
                const bookingDate = bookingDates[index];
                button.text(`BOOKING ${index + 1}/${bookingDates.length}...`);
                const requestData = [
                    { name: "date", value: bookingDate },
                    { name: "date_until", value: bookingDate },
                    ...data
                ];
                try {
                    const response = await $.ajax({ type: "POST", url: bs + ajax.url.post_create_booking, data: $.param(requestData), dataType: "json" });
                    if (response.status === "success") successCount += 1;
                    else failures.push({ date: bookingDate, message: response.msg || response.message || "Booking could not be saved." });
                } catch (xhr) {
                    failures.push({
                        date: bookingDate,
                        message: (xhr.responseJSON && (xhr.responseJSON.msg || xhr.responseJSON.message)) || "Request failed."
                    });
                }
            }

            if (successCount > 0) {
                state.quickCloseRequested = true;
                $("#smr-v2-quick-booking").modal("hide");
                state.calendar.unselect();
                await loadEvents();
                if (typeof reloadTable === "function" && hasInitializedBookingTable) reloadTable();
            }
            if (!failures.length) {
                showNotification("alert-success", `${successCount} booking${successCount === 1 ? "" : "s"} created successfully`, "top", "center");
            } else if (successCount > 0) {
                Swal.fire(
                    "Booking partially completed",
                    `${successCount} booking(s) created. Failed: ${failures.map(item => `${moment(item.date).format("D MMM")}: ${item.message}`).join("; ")}`,
                    "warning"
                );
            } else {
                showQuickError(failures.map(item => `${moment(item.date).format("D MMM")}: ${item.message}`).join("; "));
            }
        } catch (_) {
            showQuickError("Booking could not be saved. Check the connection and room availability.");
        } finally {
            button.html(originalButtonHtml).prop("disabled", false);
        }
    }

    function showQuickError(message) {
        $("#smr-v2-quick-error").text(message).removeClass("hidden");
    }

    function syncCalendarLayout() {
        if (!state.calendar || $("#room-schedule-v2").hasClass("hidden")) return;
        const shell = document.querySelector("#room-schedule-v2 .smr-calendar-shell");
        const calendarElement = document.getElementById("smr-v2-calendar");
        if (!shell || !calendarElement) return;
        const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
        const isMobile = window.matchMedia("(max-width: 767px)").matches;

        if (isMobile) {
            shell.style.removeProperty("height");
        } else {
            const shellTop = shell.getBoundingClientRect().top;
            shell.style.height = Math.max(360, Math.floor(viewportHeight - shellTop - 12)) + "px";
        }

        const shellBottom = isMobile ? viewportHeight - 12 : shell.getBoundingClientRect().bottom;
        const calendarTop = calendarElement.getBoundingClientRect().top;
        const availableHeight = Math.max(360, Math.floor(Math.min(viewportHeight - 12, shellBottom) - calendarTop - (isMobile ? 0 : 18)));
        const currentHeight = Number(state.calendar.getOption("height"));
        if (!Number.isFinite(currentHeight) || Math.abs(currentHeight - availableHeight) > 1) {
            state.calendar.setOption("height", availableHeight);
        }
        state.calendar.updateSize();
        applyRoomCalendarSettings();
    }

    function scheduleCalendarLayout() {
        if (state.layoutFrame) cancelAnimationFrame(state.layoutFrame);
        state.layoutFrame = requestAnimationFrame(() => {
            state.layoutFrame = null;
            syncCalendarLayout();
        });
    }

    function initializeCalendar() {
        const element = document.getElementById("smr-v2-calendar");
        state.calendar = new FullCalendar.Calendar(element, {
            locale: "en",
            initialView: "timeGridFutureWeek",
            initialDate: moment().format("YYYY-MM-DD"),
            headerToolbar: { left: "today prev,next", center: "title", right: "dayGridMonth,timeGridFutureWeek,timeGridDay" },
            buttonText: { today: "Today", month: "Month", week: "Week", day: "Day" },
            views: {
                timeGridFutureWeek: {
                    type: "timeGrid",
                    duration: { days: 7 },
                    dateAlignment: "day",
                    buttonText: "Week"
                }
            },
            firstDay: 1,
            height: 500,
            expandRows: false,
            allDaySlot: false,
            nowIndicator: true,
            slotMinTime: "06:00:00",
            slotMaxTime: "23:30:00",
            slotDuration: "00:30:00",
            snapDuration: "00:15:00",
            scrollTime: "07:00:00",
            selectable: true,
            selectMirror: true,
            selectOverlap: false,
            selectMinDistance: 5,
            editable: false,
            dayMaxEvents: true,
            datesSet: info => {
                state.rangeStart = info.start;
                state.rangeEnd = info.end;
                loadEvents();
            },
            selectAllow: info => {
                renderSelectionDuration(info);
                return !!selectedRoom();
            },
            select: info => openQuickBooking(info.start, info.end, info.allDay),
            dateClick: info => {
                const isMonth = info.allDay || info.view.type === "dayGridMonth";
                if (isMonth) {
                    openTimePickerForDate(info.date);
                    return;
                }
                const room = selectedRoom();
                const duration = roomPolicy(room || {}).defaultDuration;
                const end = moment(info.date).add(duration, "minutes");
                openQuickBooking(info.date, end, false);
            },
            dayCellClassNames: info => dateRestriction(info.date, selectedRoom()) ? ["smr-restricted-day"] : [],
            dayHeaderClassNames: info => dayHeaderRestriction(info, selectedRoom()) ? ["smr-restricted-day-header"] : [],
            dayCellDidMount: info => {
                const reason = dateRestriction(info.date, selectedRoom());
                if (reason) info.el.setAttribute("title", reason);
            },
            dayHeaderDidMount: info => {
                const room = selectedRoom();
                const reason = dayHeaderRestriction(info, room);
                if (reason) info.el.setAttribute("title", reason);
                if (isNonWorkingDay(info.date, room)) {
                    const header = info.el.querySelector(".fc-col-header-cell-cushion");
                    if (header && !header.querySelector(".smr-room-unavailable-label")) {
                        const label = document.createElement("small");
                        label.className = "smr-room-unavailable-label";
                        label.textContent = "Room unavailable";
                        header.appendChild(label);
                    }
                }
            },
            slotLaneDidMount: info => {
                const room = selectedRoom();
                if (room) info.el.setAttribute("title", `Room booking rules: ${policySummary(room)}`);
            },
            slotLabelDidMount: info => {
                const room = selectedRoom();
                if (room) info.el.setAttribute("title", `Room booking hours: ${policySummary(room)}`);
            },
            eventClick: info => showEvent(info.event.extendedProps.booking),
            eventDidMount: info => {
                info.el.setAttribute("title", `${info.event.title} · ${info.event.extendedProps.room} · ${info.event.extendedProps.visualStatus}`);
            }
        });
        state.calendar.render();
        scheduleCalendarLayout();
    }

    async function initialize() {
        if (state.initialized) {
            scheduleCalendarLayout();
            return;
        }
        if (typeof FullCalendar === "undefined") {
            $("#smr-v2-calendar").html('<div class="alert alert-danger">Library kalender gagal dimuat.</div>');
            return;
        }
        await ensureData();
        fillFilters();
        initializeCalendar();
        applyRoomCalendarSettings();
        state.initialized = true;
        scheduleCalendarLayout();
    }

    function parseDeepLinkParams() {
        const params = new URLSearchParams(window.location.search);
        const roomId = params.get("roomId");
        const date = params.get("date");
        const bookingId = params.get("bookingId");
        if (!roomId && !date && !bookingId) return null;
        return { roomId, date, bookingId };
    }

    function clearDeepLinkParams() {
        const url = new URL(window.location.href);
        ["roomId", "date", "bookingId", "scheduleVersion"].forEach(key => url.searchParams.delete(key));
        window.history.replaceState({}, document.title, url.pathname + (url.search || "") + url.hash);
    }

    async function applyDeepLink(link) {
        if (!link) return;
        if (link.roomId) {
            state.selectedRoomId = String(link.roomId);
            $("#smr-v2-room").val(state.selectedRoomId);
            updateSelectedRoomState();
        }
        if (link.date && state.calendar) state.calendar.gotoDate(link.date);
        await loadEvents();
        if (link.bookingId) {
            const match = state.events.find(item => String(item.booking_id) === String(link.bookingId));
            if (match) showEvent(match);
        }
        clearDeepLinkParams();
    }

    $(document).on("click", "[data-schedule-version]", function () {
        const version = String($(this).data("scheduleVersion"));
        $("[data-schedule-version]").removeClass("active");
        $(this).addClass("active");
        $("#room-schedule-v1").toggleClass("hidden", version !== "1");
        $("#room-schedule-v2").toggleClass("hidden", version !== "2");
        if (version === "1" && typeof ensureV1Initialized === "function") {
            void ensureV1Initialized();
        }
        if (version === "2") {
            initialize();
            setTimeout(scheduleCalendarLayout, 250);
        }
    });
    $(function () {
        const deepLink = parseDeepLinkParams();
        if (deepLink && $("#room-schedule-v2").hasClass("hidden") && $('[data-schedule-version="2"]').length) {
            $('[data-schedule-version]').removeClass("active");
            $('[data-schedule-version="2"]').addClass("active");
            $("#room-schedule-v1").addClass("hidden");
            $("#room-schedule-v2").removeClass("hidden");
        }
        if (!$("#room-schedule-v2").hasClass("hidden")) {
            initialize().then(() => { if (deepLink) applyDeepLink(deepLink); });
        }
    });
    $(window).on("resize.smrCalendar orientationchange.smrCalendar", scheduleCalendarLayout);
    $(document).on("fullscreenchange webkitfullscreenchange", scheduleCalendarLayout);
    $(document).on("transitionend", ".sidebar,.navbar,.content", scheduleCalendarLayout);
    $(document).on("change", "#smr-v2-building,#smr-v2-capacity", function () {
        state.selectedRoomId = "";
        $("#smr-v2-room-search").val("");
        fillRoomCards();
        applyFilters();
    });
    let $infoTooltip;
    function showInfoTooltip(icon) {
        if (!$infoTooltip) $infoTooltip = $('<div class="smr-tooltip-float" role="tooltip"></div>').appendTo(document.body);
        const rect = icon.getBoundingClientRect();
        const text = icon.getAttribute("data-tooltip") || "";
        $infoTooltip.text(text).css({ left: "0px", top: "-9999px" }).addClass("is-visible");
        const tipRect = $infoTooltip[0].getBoundingClientRect();
        let left = rect.left;
        let top = rect.bottom + 8;
        if (top + tipRect.height > window.innerHeight - 8) top = rect.top - tipRect.height - 8;
        if (left + tipRect.width > window.innerWidth - 8) left = window.innerWidth - tipRect.width - 8;
        if (left < 8) left = 8;
        $infoTooltip.css({ left: left + "px", top: top + "px" });
    }
    function hideInfoTooltip() {
        if ($infoTooltip) $infoTooltip.removeClass("is-visible");
    }
    $(document).on("mouseenter focus", ".smr-info-icon[data-tooltip]", function () { showInfoTooltip(this); });
    $(document).on("mouseleave blur", ".smr-info-icon[data-tooltip]", hideInfoTooltip);
    $("#room-schedule-v2").on("scroll", hideInfoTooltip);
    $(".smr-calendar-sidebar,.smr-room-card-list").on("scroll", hideInfoTooltip);
    $(document).on("click", ".smr-room-card", function () {
        state.selectedRoomId = String($(this).data("roomId") || "");
        $("#smr-v2-room").val(state.selectedRoomId);
        updateSelectedRoomState();
        loadEvents();
    });
    let roomSearchTimer;
    $(document).on("input", "#smr-v2-room-search", function () {
        clearTimeout(roomSearchTimer);
        roomSearchTimer = setTimeout(fillRoomCards, 150);
    });
    let employeeSearchTimer;
    let employeeSearchRequest;
    $(document).on("input", "#room-schedule-v2 .bootstrap-select .bs-searchbox input", function () {
        const select = $(this).closest(".bootstrap-select").find("select.smr-remote-employee");
        if (!select.length || select.prop("disabled")) return;
        const query = String($(this).val() || "").trim();
        clearTimeout(employeeSearchTimer);
        if (query.length < 2) return;
        employeeSearchTimer = setTimeout(async function () {
            if (employeeSearchRequest && employeeSearchRequest.abort) employeeSearchRequest.abort();
            try {
                employeeSearchRequest = $.ajax({ url: bs + ajax.url.get_employees, data: { query, isLimit: true }, dataType: "json" });
                const response = await employeeSearchRequest;
                if (response.status !== "success" || !Array.isArray(response.collection)) return;
                mergeEmployees(response.collection);
                appendEmployees(`#${select.attr("id")}`, response.collection);
                const searchInput = select.parent().find(".bs-searchbox input");
                searchInput.val(query).trigger("propertychange");
            } catch (error) {
                if (!error || error.statusText !== "abort") showNotification("alert-danger", "Employee search failed", "bottom", "left");
            } finally {
                employeeSearchRequest = null;
            }
        }, 300);
    });
    $(document).on("change", "#smr-v2-person", loadEvents);
    $(document).on("change", "#smr-v2-status-filter", applyFilters);
    $(document).on("change", "#smr-v2-quick-organizer", function () {
        syncQuickOrganizerAttendee();
        updatePantryVisibility();
        renderInternalRoster("quick");
    });
    $(document).on("change", "#smr-v2-quick-attendees", function () {
        syncQuickOrganizerAttendee();
        renderInternalRoster("quick");
    });
    $(document).on("click", "#smr-v2-internal-count", function () { openInternalRoster("quick"); });
    $(document).on("change", "#smr-v2-detail-internal", function () { renderInternalRoster("detail"); });
    $(document).on("click", "#smr-v2-detail-internal-selected-count", function () { openInternalRoster("detail"); });
    $(document).on("click", "#smr-v2-detail-external-selected-count", function () {
        if (!state.detailExternalAttendees.length) return;
        state.detailExternalRosterOpen = !state.detailExternalRosterOpen;
        renderDetailPendingExternal();
    });
    $(document).on("click", "[data-close-internal-roster]", closeInternalRoster);
    $(document).on("click", ".smr-internal-unselect", function () {
        const removedId = String($(this).attr("data-employee-id") || "");
        const selector = state.internalRosterContext === "detail" ? "#smr-v2-detail-internal" : "#smr-v2-quick-attendees";
        if (state.internalRosterContext !== "detail" && removedId === String($("#smr-v2-quick-organizer").val() || "")) {
            syncQuickOrganizerAttendee();
            renderInternalRoster("quick");
            return;
        }
        const selectedIds = ($(selector).val() || []).map(String).filter(id => id !== removedId);
        $(selector).val(selectedIds);
        refreshPicker(selector);
        renderInternalRoster(state.internalRosterContext);
        if (!selectedIds.length) closeInternalRoster();
    });
    $(document).on("keydown", function (event) {
        if (event.key === "Escape" && !$("#smr-v2-time-picker").hasClass("hidden")) closeTimePicker();
        else if (event.key === "Escape" && !$("#smr-v2-internal-roster").hasClass("hidden")) closeInternalRoster();
        else if (event.key === "Escape" && !$("#smr-v2-detail-extend-menu").hasClass("hidden")) closeExtendMenu();
        else if (event.key === "Escape" && !$("#smr-v2-meeting-detail").hasClass("hidden")) closeMeetingDetail();
    });
    $(document).on("click", "[data-close-time-picker]", closeTimePicker);
    $(document).on("click", "[data-close-meeting-detail]", closeMeetingDetail);
    $(document).on("click", "#smr-v2-detail-add-external", addDetailExternalAttendee);
    $(document).on("keydown", "#smr-v2-detail-external-name,#smr-v2-detail-external-email,#smr-v2-detail-external-company,#smr-v2-detail-external-position", function (event) {
        if (event.key === "Enter") { event.preventDefault(); addDetailExternalAttendee(); }
    });
    $(document).on("click", ".smr-detail-remove-external", function () {
        state.detailExternalAttendees.splice(Number($(this).data("index")), 1);
        renderDetailPendingExternal();
    });
    $(document).on("click", "#smr-v2-detail-save-attendees", saveDetailAttendees);
    $(document).on("scroll", ".smr-attendee-table-scroll", function () {
        if (this.scrollTop + this.clientHeight >= this.scrollHeight - 40) appendDetailAttendeeBatch(String($(this).data("attendee-type") || ""));
    });
    let detailAttendeeSearchTimer;
    $(document).on("input", "#smr-v2-detail-internal-search,#smr-v2-detail-external-search", function () {
        const type = this.id === "smr-v2-detail-internal-search" ? "internal" : "external";
        const value = $(this).val();
        clearTimeout(detailAttendeeSearchTimer);
        detailAttendeeSearchTimer = setTimeout(() => applyDetailAttendeeFilter(type, value), 150);
    });
    $(document).on("click", "#smr-v2-detail-reschedule", rescheduleDetailMeeting);
    $(document).on("click", "#smr-v2-detail-extend", extendDetailMeeting);
    $(document).on("click", ".smr-extend-option", submitDetailExtension);
    $(document).on("click", function (event) {
        if (!$(event.target).closest("#smr-v2-detail-extend-wrap").length && !$("#smr-v2-detail-extend-menu").hasClass("hidden")) closeExtendMenu();
    });
    $(document).on("click", "#smr-v2-detail-end", endDetailMeeting);
    $(document).on("click", "#smr-v2-detail-cancel", cancelDetailMeeting);
    $(document).on("click", "#smr-v2-detail-attend", function () { submitAttendance(1); });
    $(document).on("click", "#smr-v2-detail-decline", function () { submitAttendance(2); });
    $(document).on("change", "#smr-v2-pantry-package", function () { loadPantryItems($(this).val()); });
    $(document).on("input", ".smr-pantry-qty,.smr-pantry-note", function () {
        const row = $(this).closest(".smr-pantry-item");
        const item = state.pantryItems[Number(row.data("index"))];
        if (!item) return;
        item.qty = Number(row.find(".smr-pantry-qty").val() || 0);
        item.note = String(row.find(".smr-pantry-note").val() || "");
    });
    $(document).on("change", "#smr-v2-quick-date,#smr-v2-quick-start,#smr-v2-quick-end", loadAvailableRooms);
    $(document).on("submit", "#smr-v2-quick-form", submitQuickBooking);
    $(document).on("click", "#smr-v2-quick-booking [data-dismiss='modal']", function () {
        state.quickCloseRequested = true;
    });
    $(document).on("click", "#smr-v2-quick-booking .btn-link", function () {
        state.quickCloseRequested = true;
    });
    $(document).on("click", "#smr-v2-add-external", function () { addExternalAttendee(true); });
    $(document).on("change", "#smr-v2-external-from-vms", syncVisitorShareLinkMode);
    $(document).on("keydown", "#smr-v2-external-name,#smr-v2-external-email,#smr-v2-external-company,#smr-v2-external-position", function (event) {
        if (event.key === "Enter") { event.preventDefault(); addExternalAttendee(true); }
    });
    $(document).on("click", ".smr-remove-external", function () {
        state.externalAttendees.splice(Number($(this).data("index")), 1);
        renderExternalAttendees();
    });
    $(document).on("shown.bs.modal", "#smr-v2-quick-booking", function () {
        state.quickBookingOpen = true;
        state.quickCloseRequested = false;
    });
    $(document).on("hide.bs.modal", "#smr-v2-quick-booking", function (event) {
        if (!state.quickCloseRequested) event.preventDefault();
    });
    $(document).on("hidden.bs.modal", "#smr-v2-quick-booking", function () {
        state.quickBookingOpen = false;
        state.quickCloseRequested = false;
        $("#smr-v2-internal-roster").addClass("hidden").attr("aria-hidden", "true");
        state.quickBookingDates = [];
        state.quickIsMonthBooking = false;
        if (state.calendar) state.calendar.unselect();
    });
    $(window).on("beforeunload", function (event) {
        if (!state.quickBookingOpen) return undefined;
        event.preventDefault();
        event.returnValue = "";
        return "";
    });
    let searchTimer;
    $(document).on("input", "#smr-v2-search", function () {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(applyFilters, 180);
    });
})();
