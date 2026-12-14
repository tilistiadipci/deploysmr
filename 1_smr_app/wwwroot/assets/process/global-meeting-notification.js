(function () {
    "use strict";

    let meetings = [];
    let selectedMeeting = null;
    const meetingPageSize = 3;
    let nextMeetingOffset = 0;
    let hasMoreMeetings = true;
    let meetingsLoading = false;
    let meetingsLoaded = false;
    let meetingCount = 0;
    let meetingCountLoading = false;
    let extendOptions = [];

    function escapeHtml(value) {
        return $("<div>").text(value == null ? "" : String(value)).html();
    }

    function clockTime(value) {
        const text = String(value || "");
        const isoTime = text.match(/T(\d{2}:\d{2})/);
        if (isoTime) return isoTime[1];
        const plainTime = text.match(/^(\d{1,2}:\d{2})/);
        return plainTime ? plainTime[1] : "";
    }

    function meetingTime(item) {
        if (item.time) return String(item.time);
        const start = clockTime(item.server_start || item.start);
        const end = clockTime(item.server_end || item.end);
        return start && end ? start + " - " + end : "Meeting is currently running";
    }

    function meetingDate(item) {
        const value = String(item.server_date || item.date || item.start || "");
        const parts = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
        return parts ? parts[3] + "/" + parts[2] + "/" + parts[1] : "Date unavailable";
    }

    function meetingDateValue(item) {
        const value = String(item.server_date || item.date || item.server_start || item.start || "");
        const parts = value.match(/^(\d{4}-\d{2}-\d{2})/);
        return parts ? parts[1] : "";
    }

    function meetingStatus(item) {
        if (!item || Number(item.is_canceled) === 1 || Number(item.is_expired) === 1 || Number(item.end_early_meeting) === 1) return null;
        const start = new Date(item.server_start || item.start).getTime();
        const end = new Date(item.server_end || item.end).getTime() + (Number(item.extended_duration || 0) * 60000);
        const now = Date.now();
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now) return null;
        return start <= now
            ? { key: "progress", label: "In Progress" }
            : { key: "schedule", label: "In Schedule" };
    }

    function attendeeLists(item) {
        const lists = (item && item.attendees_list) || {};
        return {
            internal: Array.isArray(lists.internal_attendess) ? lists.internal_attendess : [],
            external: Array.isArray(lists.external_attendess) ? lists.external_attendess : []
        };
    }

    function attendanceStatus(attendee) {
        const status = Number(attendee && attendee.attendance_status);
        if (status === 1) return { key: "attend", label: "Attend" };
        if (status === 2) return { key: "decline", label: "Decline" };
        return null;
    }

    function attendanceNote(attendee) {
        const status = attendanceStatus(attendee);
        return status
            ? '<small class="smr-global-attendance-note is-' + status.key + '">' + status.label + '</small>'
            : "";
    }

    function isOrganizer(item) {
        return String(item && item.pic_nik || "") === String((app.auth || {}).nik || "");
    }

    function canManageMeeting(item) {
        return String((app.auth || {}).level || "") !== "2" ||
            String((app.auth || {}).nik || "") === String(item && item.created_by || "") ||
            isOrganizer(item);
    }

    function attendeeCheckbox(attendee, group, organizer) {
        if (!organizer) return "";
        return '<td class="smr-global-attendee-select-column"><input type="checkbox" class="smr-global-attendee-checkbox" data-attendee-group="' + group + '" value="' + escapeHtml(attendee.id) + '" aria-label="Select attendee" /></td>';
    }

    function renderAttendees(item) {
        const attendees = attendeeLists(item);
        const status = meetingStatus(item);
        const organizer = isOrganizer(item) && status && status.key === "progress";
        $("#smr-global-detail-internal-count").text(attendees.internal.length);
        $("#smr-global-detail-external-count").text(attendees.external.length);
        $("#smr-global-detail-breakdown").text(attendees.internal.length + " internal · " + attendees.external.length + " external");
        $("#smr-global-detail-total").text((attendees.internal.length + attendees.external.length) + " attendees");

        $(".smr-global-attendee-select-all,.smr-global-attendee-select-column").toggleClass("hidden", !organizer);
        $("[data-select-all-attendees]").prop("checked", false);

        $("#smr-global-detail-internal-body").html(attendees.internal.length ? attendees.internal.map(function (attendee) {
            const name = attendee.employee_name || attendee.name || "-";
            const email = attendee.employee_email || attendee.email || "-";
            const isPic = String(attendee.nik || "") === String(item.pic_nik || "");
            return '<tr>' + attendeeCheckbox(attendee, "internal", organizer) + '<td><strong>' + escapeHtml(name) + (isPic ? ' <span class="smr-global-pic-badge">PIC</span>' : '') + '</strong><small>' + escapeHtml(email) + '</small>' + attendanceNote(attendee) + '</td>' +
                '<td>' + escapeHtml(attendee.nik || "-") + '</td>' +
                '<td><strong>' + escapeHtml(attendee.position || "-") + '</strong><small>' + escapeHtml(attendee.company || "-") + '</small></td></tr>';
        }).join("") : '<tr><td colspan="4" class="smr-global-detail-empty">No internal attendees.</td></tr>');

        $("#smr-global-detail-external-body").html(attendees.external.length ? attendees.external.map(function (attendee) {
            return '<tr>' + attendeeCheckbox(attendee, "external", organizer) + '<td><strong>' + escapeHtml(attendee.name || "-") + '</strong>' + attendanceNote(attendee) + '</td>' +
                '<td>' + escapeHtml(attendee.email || "-") + '</td>' +
                '<td>' + escapeHtml(attendee.company || attendee.position || "-") + '</td></tr>';
        }).join("") : '<tr><td colspan="4" class="smr-global-detail-empty">No external attendees.</td></tr>');
    }

    function filterAttendeeRows(type, rawQuery) {
        const query = String(rawQuery || "").trim().toLowerCase();
        const body = $(type === "internal" ? "#smr-global-detail-internal-body" : "#smr-global-detail-external-body");
        let matched = 0;
        let total = 0;
        body.find("tr").each(function () {
            const row = $(this);
            if (row.find(".smr-global-detail-empty").length) {
                row.toggle(!query);
                return;
            }
            total++;
            const isMatch = !query || row.text().toLowerCase().indexOf(query) !== -1;
            row.toggle(isMatch);
            if (isMatch) matched++;
        });
        const emptyRow = body.find(".smr-global-search-empty");
        if (query && total > 0 && matched === 0) {
            if (!emptyRow.length) body.append('<tr class="smr-global-search-empty"><td colspan="4" class="smr-global-detail-empty">No attendees match your search.</td></tr>');
        } else {
            emptyRow.remove();
        }
    }

    function canConfirmAttendance(item) {
        const mine = attendeeLists(item).internal.find(function (attendee) {
            return String(attendee.nik || "") === String((app.auth || {}).nik || "");
        });
        const status = meetingStatus(item);
        return Number(item.is_approve) === 1 && !!status && status.key === "progress" && !!mine;
    }

    function openMeetingDetail(item) {
        if (!item) return;
        const status = meetingStatus(item);
        if (!status) return;
        selectedMeeting = item;
        closeDropdown();
        $("#smr-global-detail-internal-search,#smr-global-detail-external-search").val("");
        $("#smr-global-meeting-detail")
            .toggleClass("is-in-progress", status.key === "progress")
            .toggleClass("is-in-schedule", status.key === "schedule");
        $("#smr-global-detail-status").text(status.label);
        $("#smr-global-detail-title").text(item.title || "Meeting details");
        $("#smr-global-detail-time").text(meetingDate(item) + " · " + meetingTime(item));
        $("#smr-global-detail-room").text(item.room_name || "No room");
        $("#smr-global-detail-organizer").text(item.pic || "-");
        renderAttendees(item);
        const manageable = canManageMeeting(item);
        const canEditScheduled = manageable && status.key === "schedule";
        const canControlRunning = manageable && status.key === "progress" && Number(item.is_approve) === 1;
        $("#smr-global-detail-manage-actions").toggleClass("hidden", !(canEditScheduled || canControlRunning));
        $("#smr-global-detail-cancel,#smr-global-detail-reschedule").toggleClass("hidden", !canEditScheduled);
        $("#smr-global-detail-extend-wrap,#smr-global-detail-end").toggleClass("hidden", !canControlRunning);
        closeExtendMenu();
        $("#smr-global-detail-attendance-actions").toggleClass("hidden", !canConfirmAttendance(item));
        $("#smr-global-detail-attend,#smr-global-detail-decline").prop("disabled", false);
        $("#smr-global-meeting-detail").removeClass("hidden").attr("aria-hidden", "false");
        $("body").addClass("smr-global-detail-open");
        setTimeout(function () { $("#smr-global-meeting-detail .smr-global-detail-close").focus(); }, 0);
    }

    function closeMeetingDetail() {
        closeExtendMenu();
        selectedMeeting = null;
        $("#smr-global-meeting-detail").addClass("hidden").attr("aria-hidden", "true");
        $("body").removeClass("smr-global-detail-open");
    }

    function closeExtendMenu() {
        extendOptions = [];
        $("#smr-global-detail-extend-menu").addClass("hidden").empty();
        $("#smr-global-detail-extend").attr("aria-expanded", "false").prop("disabled", false)
            .find("span").text("EXTEND");
    }

    async function refreshAfterMeetingAction(message) {
        closeMeetingDetail();
        meetings = [];
        meetingsLoaded = false;
        nextMeetingOffset = 0;
        await loadMeetingCount();
        if (typeof showNotification === "function") showNotification("alert-success", message, "top", "center");
    }

    function openRoomSchedule() {
        if (!selectedMeeting) return;
        const item = selectedMeeting;
        const bookingUrl = $("#smr-global-meeting-notification").data("bookingUrl") || "/booking";
        const params = new URLSearchParams();
        params.set("scheduleVersion", "2");
        if (item.room_id) params.set("roomId", item.room_id);
        const dateValue = meetingDateValue(item);
        if (dateValue) params.set("date", dateValue);
        if (item.booking_id) params.set("bookingId", item.booking_id);
        window.location.href = bookingUrl + "?" + params.toString();
    }

    async function cancelMeeting() {
        if (!selectedMeeting || !app.url.cancel_booking) return;
        const item = selectedMeeting;
        const result = await Swal.fire({
            title: "Cancel " + (item.title || "meeting") + "?",
            input: "text",
            inputPlaceholder: "Reason for cancellation",
            type: "warning",
            showCancelButton: true,
            confirmButtonColor: "#d33",
            confirmButtonText: "Cancel meeting",
            inputValidator: function (value) { return !String(value || "").trim() ? "Reason for cancellation is required." : undefined; }
        });
        if (!result.value) return;
        const form = new FormData();
        form.append("id", item.id || "");
        form.append("booking_id", item.booking_id);
        form.append("name", item.title || "");
        form.append("reason", String(result.value).trim());
        try {
            const response = await $.ajax({ type: "POST", url: app.url.cancel_booking, data: form, processData: false, contentType: false, dataType: "json" });
            if (response.status !== "success") throw new Error(response.message || response.msg || "Meeting could not be canceled.");
            await refreshAfterMeetingAction("Meeting canceled successfully.");
        } catch (error) {
            if (typeof showNotification === "function") showNotification("alert-danger", error.message || "Meeting could not be canceled.", "bottom", "left");
        }
    }

    async function endMeeting() {
        if (!selectedMeeting || !app.url.end_meeting) return;
        const item = selectedMeeting;
        const result = await Swal.fire({
            title: "End " + (item.title || "meeting") + "?",
            text: "The meeting will be ended now.",
            type: "warning",
            showCancelButton: true,
            confirmButtonText: "End meeting"
        });
        if (!result.value) return;
        const form = new FormData();
        form.append("id", item.id || "");
        form.append("booking_id", item.booking_id);
        form.append("name", item.title || "");
        form.append("user", false);
        try {
            const response = await $.ajax({ type: "POST", url: app.url.end_meeting, data: form, processData: false, contentType: false, dataType: "json" });
            if (response.status !== "success") throw new Error(response.message || response.msg || "Meeting could not be ended.");
            await refreshAfterMeetingAction("Meeting ended successfully.");
        } catch (error) {
            if (typeof showNotification === "function") showNotification("alert-danger", error.message || "Meeting could not be ended.", "bottom", "left");
        }
    }

    function localDateTimeParts() {
        const now = new Date();
        const pad = function (value) { return String(value).padStart(2, "0"); };
        return {
            date: now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()),
            time: pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds())
        };
    }

    async function toggleExtendMenu(event) {
        if (event) event.stopPropagation();
        if (!selectedMeeting || !app.url.check_extend_meeting_time) return;
        const menu = $("#smr-global-detail-extend-menu");
        if (!menu.hasClass("hidden")) {
            closeExtendMenu();
            return;
        }
        const now = localDateTimeParts();
        const button = $("#smr-global-detail-extend").prop("disabled", true).attr("aria-expanded", "true");
        button.find("span").text("CHECKING...");
        try {
            const response = await $.ajax({
                url: app.url.check_extend_meeting_time,
                data: { booking_id: selectedMeeting.booking_id, date: now.date, time: now.time },
                dataType: "json"
            });
            extendOptions = response.status === "success" && Array.isArray(response.collection)
                ? response.collection.filter(function (option) { return Number(option.book) === 0; })
                : [];
            if (!extendOptions.length) {
                closeExtendMenu();
                if (typeof showNotification === "function") showNotification("alert-warning", response.message || response.msg || "No extend slot is available.", "bottom", "left");
                return;
            }
            menu.html(extendOptions.map(function (option, index) {
                return '<button type="button" class="smr-global-extend-option" role="menuitem" data-index="' + index + '">' + escapeHtml(option.duration) + ' mins</button>';
            }).join("")).removeClass("hidden");
            button.prop("disabled", false).find("span").text("EXTEND");
        } catch (error) {
            closeExtendMenu();
            if (typeof showNotification === "function") showNotification("alert-danger", error.message || "Meeting could not be extended.", "bottom", "left");
        }
    }

    async function submitExtension(event) {
        event.stopPropagation();
        const item = selectedMeeting;
        const index = Number($(event.currentTarget).data("index"));
        const option = extendOptions[index];
        if (!item || !option || !app.url.set_extend_meeting) return;
        const result = await Swal.fire({
            title: "Extend " + (item.title || "meeting") + "?",
            text: "The meeting will be extended by " + option.duration + " minutes.",
            type: "warning",
            showCancelButton: true,
            confirmButtonText: "Extend meeting"
        });
        if (!result.value) return;
        const form = new FormData();
        form.append("booking_id", item.booking_id);
        form.append("index", index);
        form.append("extend", option.duration);
        form.append("name", item.title || "");
        try {
            const response = await $.ajax({ type: "POST", url: app.url.set_extend_meeting, data: form, processData: false, contentType: false, dataType: "json" });
            if (response.status !== "success") throw new Error(response.message || response.msg || "Meeting could not be extended.");
            await refreshAfterMeetingAction("Meeting extended successfully.");
        } catch (error) {
            if (typeof showNotification === "function") showNotification("alert-danger", error.message || "Meeting could not be extended.", "bottom", "left");
        }
    }

    function render() {
        const total = meetings.length;
        const label = meetingCount > 3 ? "More than 3 meetings" : meetingCount + " " + (meetingCount === 1 ? "meeting" : "meetings");
        $("#smr-global-meeting-notification").toggleClass("has-meetings", meetingCount > 0);
        $("#smr-global-meeting-label").text("Meetings");
        $("#smr-global-meeting-badge").text(meetingCount > 3 ? "3+" : meetingCount).toggleClass("hidden", meetingCount === 0);
        $("#smr-global-meeting-button").attr("aria-label", label);

        const list = $("#smr-global-meeting-list");
        if (!total) {
            const emptyMessage = meetingsLoading
                ? "Loading meetings..."
                : "No meetings are in progress or in schedule.";
            list.html('<div class="smr-global-meeting-empty">' + emptyMessage + '</div>');
            return;
        }

        const cards = meetings.map(function (item, index) {
            const status = meetingStatus(item);
            return '<button type="button" class="smr-global-meeting-card" data-meeting-index="' + index + '">' +
                '<span class="smr-global-meeting-card-body">' +
                    '<strong>' + escapeHtml(item.title || "Meeting") + '</strong>' +
                    '<small>' + escapeHtml(item.room_name || "No room") + '</small>' +
                    '<span class="smr-global-meeting-meta"><small>' + escapeHtml(meetingDate(item)) + ' &middot; ' + escapeHtml(meetingTime(item)) + '</small>' +
                    '<span class="smr-global-meeting-status is-' + status.key + '">' + status.label + '</span></span>' +
                '</span>' +
            '</button>';
        }).join("");
        const loadMore = hasMoreMeetings
            ? '<button type="button" class="smr-global-meeting-load-more"' + (meetingsLoading ? " disabled" : "") + '>' + (meetingsLoading ? "Loading meetings..." : "Click for more meetings") + '</button>'
            : "";
        list.html(cards + loadMore);
    }

    function closeDropdown() {
        $("#smr-global-meeting-dropdown").removeClass("open").attr("aria-hidden", "true");
        $("#smr-global-meeting-button").attr("aria-expanded", "false");
    }

    async function loadMeetings(reset) {
        if (!app.url.get_in_progress_bookings || meetingsLoading) return;
        const shouldReset = reset !== false;
        if (!shouldReset && !hasMoreMeetings) return;

        if (shouldReset) {
            nextMeetingOffset = 0;
        }
        meetingsLoading = true;
        render();
        try {
            const response = await $.ajax({
                url: app.url.get_in_progress_bookings,
                data: {
                    attendee_only: true,
                    limit: meetingPageSize + 1,
                    offset: nextMeetingOffset
                },
                dataType: "json"
            });
            const collection = Array.isArray(response.collection) ? response.collection : [];
            const page = collection.slice(0, meetingPageSize)
                .filter(function (item) { return meetingStatus(item) !== null; });
            hasMoreMeetings = collection.length > meetingPageSize;
            nextMeetingOffset += Math.min(meetingPageSize, collection.length);

            if (shouldReset) {
                meetings = page;
            } else {
                const existingIds = new Set(meetings.map(function (item) { return item.booking_id; }));
                page.forEach(function (item) {
                    if (!existingIds.has(item.booking_id)) meetings.push(item);
                });
            }
            meetingsLoaded = true;
        } catch (_) {
            // Pertahankan data terakhir jika refresh berkala gagal.
        } finally {
            meetingsLoading = false;
            render();
        }
    }

    async function loadMeetingCount() {
        if (!app.url.get_in_progress_booking_count || meetingCountLoading) return;
        meetingCountLoading = true;
        try {
            const response = await $.ajax({
                url: app.url.get_in_progress_booking_count,
                dataType: "json"
            });
            const newCount = Math.max(0, Number(response.collection) || 0);
            if (newCount !== meetingCount) {
                meetingCount = newCount;
                meetings = [];
                meetingsLoaded = false;
                nextMeetingOffset = 0;
                hasMoreMeetings = newCount > meetingPageSize;
            }
            render();

            if (meetingCount > 0 && !meetingsLoaded && $("#smr-global-meeting-dropdown").hasClass("open")) {
                loadMeetings(true);
            }
        } catch (_) {
            // Pertahankan count terakhir jika polling gagal.
        } finally {
            meetingCountLoading = false;
        }
    }

    window.refreshMeetingProgressNotifications = loadMeetingCount;

    async function submitAttendance(status) {
        if (!selectedMeeting || !app.url.confirm_attendance) return;
        const organizer = isOrganizer(selectedMeeting);
        const selectedIds = organizer
            ? $(".smr-global-attendee-checkbox:checked").map(function () { return $(this).val(); }).get()
            : [];
        if (organizer && selectedIds.length === 0) {
            if (typeof showNotification === "function") showNotification("alert-warning", "Select at least one attendee.", "bottom", "left");
            return;
        }
        const attending = Number(status) === 1;
        const result = await Swal.fire({
            title: attending ? "Note (optional)" : "Reason for not attending",
            input: "text",
            showCancelButton: true,
            confirmButtonText: attending ? "Confirm attendance" : "Confirm decline",
            reverseButtons: true,
            inputValidator: function (value) {
                return !attending && !String(value || "").trim() ? "Reason for not attending is required." : undefined;
            }
        });
        if (result.value === undefined) return;

        const buttons = $("#smr-global-detail-attend,#smr-global-detail-decline").prop("disabled", true);
        const bookingId = selectedMeeting.booking_id;
        const form = new FormData();
        form.append("booking_id", bookingId);
        form.append("nik", (app.auth || {}).nik || "");
        form.append("status", status);
        form.append("attendance_reason", result.value || "");
        selectedIds.forEach(function (id) { form.append("attendee_ids", id); });
        try {
            const response = await $.ajax({
                type: "POST",
                url: app.url.confirm_attendance,
                data: form,
                processData: false,
                contentType: false,
                dataType: "json"
            });
            if (response.status !== "success") throw new Error(response.message || response.msg || "Attendance could not be updated.");
            const changedIds = new Set(selectedIds.map(String));
            const ownNik = String((app.auth || {}).nik || "");
            const attendees = attendeeLists(selectedMeeting).internal.concat(attendeeLists(selectedMeeting).external);
            attendees.forEach(function (attendee) {
                const selectedByOrganizer = organizer && changedIds.has(String(attendee.id));
                const isOwnAttendance = !organizer && String(attendee.nik || "") === ownNik;
                if (selectedByOrganizer || isOwnAttendance) {
                    attendee.attendance_status = status;
                    attendee.attendance_reason = result.value || "";
                }
            });
            renderAttendees(selectedMeeting);
            buttons.prop("disabled", false);
            loadMeetings(true);
            const successMessage = organizer
                ? "Attendance updated for " + selectedIds.length + " attendee(s)."
                : "Your attendance has been updated.";
            if (typeof showNotification === "function") showNotification("alert-success", successMessage, "top", "center");
        } catch (error) {
            buttons.prop("disabled", false);
            if (typeof showNotification === "function") showNotification("alert-danger", error.message || "Attendance could not be updated.", "bottom", "left");
        }
    }

    $(function () {
        render();
        loadMeetingCount();
        window.setInterval(loadMeetingCount, 60000);

        $(document).on("click", "#smr-global-meeting-button", function (event) {
            event.stopPropagation();
            const dropdown = $("#smr-global-meeting-dropdown");
            const open = !dropdown.hasClass("open");
            dropdown.toggleClass("open", open).attr("aria-hidden", open ? "false" : "true");
            $(this).attr("aria-expanded", open ? "true" : "false");
            if (open && meetingCount > 0 && !meetingsLoaded) loadMeetings(true);
            else if (open && !meetingCountLoading && !meetingsLoaded) loadMeetingCount();
        });
        $(document).on("click", ".smr-global-meeting-card", function (event) {
            event.stopPropagation();
            openMeetingDetail(meetings[Number($(this).data("meetingIndex"))]);
        });
        $(document).on("click", ".smr-global-meeting-load-more", function (event) {
            event.stopPropagation();
            loadMeetings(false);
        });
        $("#smr-global-meeting-list").on("scroll", function () {
            const distanceFromBottom = this.scrollHeight - this.scrollTop - this.clientHeight;
            if (distanceFromBottom <= 45) loadMeetings(false);
        });
        $(document).on("click", "[data-close-global-meeting-detail]", closeMeetingDetail);
        $(document).on("click", "#smr-global-detail-reschedule", openRoomSchedule);
        $(document).on("click", "#smr-global-detail-cancel", cancelMeeting);
        $(document).on("click", "#smr-global-detail-end", endMeeting);
        $(document).on("click", "#smr-global-detail-extend", toggleExtendMenu);
        $(document).on("click", ".smr-global-extend-option", submitExtension);
        $(document).on("click", "#smr-global-detail-attend", function () { submitAttendance(1); });
        $(document).on("click", "#smr-global-detail-decline", function () { submitAttendance(2); });
        $(document).on("change", "[data-select-all-attendees]", function () {
            const group = $(this).data("selectAllAttendees");
            $('.smr-global-attendee-checkbox[data-attendee-group="' + group + '"]').prop("checked", this.checked);
        });
        $(document).on("change", ".smr-global-attendee-checkbox", function () {
            const group = $(this).data("attendeeGroup");
            const groupItems = $('.smr-global-attendee-checkbox[data-attendee-group="' + group + '"]');
            $('[data-select-all-attendees="' + group + '"]').prop("checked", groupItems.length > 0 && groupItems.filter(":checked").length === groupItems.length);
        });
        $(document).on("click", function (event) {
            if (!$(event.target).closest("#smr-global-meeting-notification").length) closeDropdown();
            if (!$(event.target).closest("#smr-global-detail-extend-wrap").length && !$("#smr-global-detail-extend-menu").hasClass("hidden")) closeExtendMenu();
        });
        $(document).on("keydown", function (event) {
            if (event.key === "Escape" && !$("#smr-global-meeting-detail").hasClass("hidden")) closeMeetingDetail();
            else if (event.key === "Escape") closeDropdown();
        });
        let globalAttendeeSearchTimer;
        $(document).on("input", "#smr-global-detail-internal-search,#smr-global-detail-external-search", function () {
            const type = this.id === "smr-global-detail-internal-search" ? "internal" : "external";
            const value = $(this).val();
            clearTimeout(globalAttendeeSearchTimer);
            globalAttendeeSearchTimer = setTimeout(function () { filterAttendeeRows(type, value); }, 150);
        });
    });
})();
