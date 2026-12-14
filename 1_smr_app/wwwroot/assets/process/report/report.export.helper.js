const REPORT_EXPORT_CHUNK_SIZE = 20;
const reportExportStates = {};

function getReportExportState(stateKey) {
    if (!reportExportStates[stateKey]) {
        reportExportStates[stateKey] = {
            isRunning: false
        };
    }

    return reportExportStates[stateKey];
}

function setReportExportButtonState(stateKey, selectors, isLoading) {
    const state = getReportExportState(stateKey);
    state.isRunning = isLoading;

    (selectors || []).forEach(selector => {
        $(selector).prop("disabled", isLoading);
    });
}

function isReportExportRunning(stateKey) {
    return getReportExportState(stateKey).isRunning;
}

function openReportExportProgress(processed, total, chunkSize, title) {
    Swal.fire({
        title: title || "Exporting...",
        html: `<div id="id_report_export_progress">${buildReportExportProgressHtml(processed, total, chunkSize)}</div>`,
        allowOutsideClick: false,
        allowEscapeKey: false,
        showConfirmButton: false,
        didOpen: () => {
            Swal.showLoading();
        }
    });
}

function updateReportExportProgress(processed, total, chunkSize) {
    const el = document.getElementById("id_report_export_progress");
    if (el) {
        el.innerHTML = buildReportExportProgressHtml(processed, total, chunkSize);
    }
}

function buildReportExportProgressHtml(processed, total, chunkSize) {
    const safeTotal = total > 0 ? total : 0;
    const percent = safeTotal > 0 ? Math.min(100, Math.round((processed / safeTotal) * 100)) : 0;

    return `
        <div style="text-align:center;">
            <div>Please wait while the export is processed</div>
            <div style="margin-top:10px;"><b>${processed}</b> / <b>${safeTotal}</b> rows processed</div>
            <div style="margin-top:6px;">${percent}% completed</div>
        </div>
    `;
}

function getReportPeriodText(selector) {
    const date = $(selector).val().split(" - ");
    const startDate = date[0] || "";
    const endDate = date[1] || "";
    const startMoment = moment(startDate, "MM/DD/YYYY", true);
    const endMoment = moment(endDate, "MM/DD/YYYY", true);

    if (startMoment.isValid() && endMoment.isValid()) {
        return `${startMoment.format("MMM DD, YYYY")} - ${endMoment.format("MMM DD, YYYY")}`;
    }

    return $(selector).val();
}

function escapeExportHtml(value) {
    return $("<div>").text(value == null ? "" : value).html();
}

async function fetchReportExportChunk(endpoint, params) {
    return await $.ajax({
        type: "GET",
        contentType: "application/json; charset=utf-8",
        dataType: "json",
        url: bs + endpoint,
        data: params
    });
}

async function runChunkedTableExport(options) {
    const chunkSize = options.chunkSize || REPORT_EXPORT_CHUNK_SIZE;

    if (isReportExportRunning(options.stateKey)) {
        return;
    }

    setReportExportButtonState(options.stateKey, options.disableSelectors || [], true);
    openReportExportProgress(0, 0, chunkSize, options.progressTitle);

    try {
        let start = 0;
        let total = 0;
        let rows = [];

        while (true) {
            const res = await fetchReportExportChunk(
                options.endpoint,
                options.getRequestData(start, chunkSize)
            );

            if (res.status == "fail") {
                throw new Error(res.message || "Export failed.");
            }

            const collection = res.collection || {};
            const chunkRows = collection.data || [];

            if (start === 0) {
                total = collection.recordsTotal || 0;
                updateReportExportProgress(0, total, chunkSize);
            }

            rows = rows.concat(chunkRows);
            updateReportExportProgress(rows.length, total, chunkSize);

            if (chunkRows.length === 0 || rows.length >= total) {
                break;
            }

            start += chunkSize;
        }

        options.exportHandler(rows, options.getMeta());
        Swal.close();
    } catch (err) {
        Swal.close();
        showNotification('alert-danger', err.message || 'Export failed.', 'top', 'center');
    } finally {
        setReportExportButtonState(options.stateKey, options.disableSelectors || [], false);
    }
}
