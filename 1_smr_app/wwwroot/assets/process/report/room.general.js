// let globalStatusInvoice = [];
// let modules;

$(function () {
    intrTime();
    initGlobalData();
    // initialLoad();
});

async function initGlobalData() {
    try {
        initRangeDate("roomusage");
        initRangeDate("organizer");
        initRangeDate("attendees");

        await fetchModules();
        await fetchBuilding();
        await fetchRoom();
        await fetchDepartment();
        await fetchEmployee();
        await fetchSettingInvoiceText();
    } finally {
        // load table
        initTableUsage();
    }
}

async function initTableUsage() {
    try {
        await initRoomUsageTable();
        await initOrganizerUsageTable();
        await initAttendeesTable();
    } finally { }
}

function intrTime() {
    setInterval(
        function () {
            var tm = moment().format('hh:mm A');
            $('#time1').html(tm);
        }, 500
    );
}

function initRangeDate(tab = "roomusage") {
    // $(`.input-group #id_${gGlobalTabs}_daterange_search`).daterangepicker({
    $(`.input-group #id_${tab}_daterange_search`).daterangepicker({
        "showDropdowns": true,
        "showWeekNumbers": true,
        "showISOWeekNumbers": true,
        "opens": "center",
        // "drops": "up",
        "startDate": moment().subtract(7, 'days').format('MM/DD/YYYY'),
        "endDate": moment().format('MM/DD/YYYY'),
        // "autoApply": true,
        ranges: {
            'Today': [moment(), moment()],
            'Yesterday': [moment().subtract(1, 'days'), moment().subtract(1, 'days')],
            'Last 7 Days': [moment().subtract(6, 'days'), moment()],
            'Last 30 Days': [moment().subtract(29, 'days'), moment()],
            'This Month': [moment().startOf('month'), moment().endOf('month')],
            'Last Month': [moment().subtract(1, 'month').startOf('month'), moment().subtract(1, 'month').endOf('month')],
            'Last Year': [moment().subtract(1, 'year').startOf('year'), moment().subtract(1, 'year').endOf('year')]
        },
        "alwaysShowCalendars": true,
    }, function (start, end, label) {
        // initRoom(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'))
    });
}

// Get API
async function fetchModules() {
    try {
        var data = await get_modules(
            "module_automation",
            "module_price",
            "module_room_advance",
            "module_int_365",
            "module_int_google",
            "module_invoice",
        );

        if (data.status == "success") {
            modules = data.collection;

            initTableHead();
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

function initTableHead() {
    // table room usage
    // if (modules.price.is_enabled == 1) {
    //     let rentCostHead = document.createElement("th");
    //     $(rentCostHead).text("Rent Cost");
    //     let statusInvHead = document.createElement("th");
    //     $(statusInvHead).text("Status Invoicing");

    //     $("#id_tbl_room").find("thead tr").append(rentCostHead);
    //     $("#id_tbl_room").find("thead tr").append(statusInvHead);
    // }

    if (modules.room_adv.is_enabled == 1) {
        // table organizer usage
        let totalAttendeesCheckinOrganizer = document.createElement("th");
        $(totalAttendeesCheckinOrganizer).text("Attendees Check-in");
        let totalApprove = document.createElement("th");
        $(totalApprove).text("Approve");

        $("#id_tbl_organizer").find("thead tr").append(totalAttendeesCheckinOrganizer);
        $("#id_tbl_organizer").find("thead tr").append(totalApprove);

        // table attendees
        let totalAttendeesCheckin = document.createElement("th");
        $(totalAttendeesCheckin).text("Attendees Check-in");
        $("#id_tbl_attendees").find("thead tr").append(totalAttendeesCheckin);
    }
}

function getModule() {
    return modules;
}

async function fetchBuilding() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_buildings
        });

        if (data.status == "success") {
            gBuilding = data.collection;

            initFilterBuilding("roomusage");
            initFilterBuilding("organizer");
            initFilterBuilding("attendees");
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

function initFilterBuilding(tab = "roomusage") {
    $(`#id_${tab}_building_search`).empty();

    $(`#id_${tab}_building_search`).append(`<option value="">All Building</option>`);

    $.each(gBuilding, function (_, item) {
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.id);

        $(`#id_${tab}_building_search`).append(opt);
        select_enable();
    });
}

async function fetchRoom() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_rooms
        });

        if (data.status == "success") {
            gRoom = data.collection;

            initFilterRoom("roomusage");
            initFilterRoom("organizer");
            initFilterRoom("attendees");
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

function initFilterRoom(tab = "roomusage") {
    $(`#id_${tab}_room_search`).empty();

    $(`#id_${tab}_room_search`).append(`<option value="">All Room</option>`);

    $.each(gRoom, function (_, item) {
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.radid);

        $(`#id_${tab}_room_search`).append(opt);
        select_enable();
    });
}

async function fetchDepartment() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_departments
        });

        if (data.status == "success") {
            gDepartment = data.collection;

            initFilterDepartment();
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

function initFilterDepartment() {
    $("#id_roomusage_department_search").empty();

    $("#id_roomusage_department_search").append(`<option value="">All Department</option>`);

    $.each(gDepartment, function (_, item) {
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        // $(opt).val(item.department_id);
        $(opt).val(item.id);

        $("#id_roomusage_department_search").append(opt);
        select_enable();
    });
}

// GLOBAL VARIABLES
let employeeCollection = [];
let lastKeyword = "";


// FETCH EMPLOYEE (LIMIT MODE)
async function fetchEmployee() {
    try {
        var data = await $.ajax({
            type: "GET",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_employees + `?isLimit=true` // selalu limit
        });

        if (data.status === "success") {

            gEmployee = data.collection || [];
            employeeCollection = [...gEmployee]; // sync global

            initFilterEmployee("organizer");
            initFilterEmployee("attendees");

        } else {
            showNotification('alert-danger', "Your session is expired, login again !!!", 'top', 'center');
        }

    } catch (err) {
        errorAjax;
    }
}


// INPUT SEARCH (MIN 3 CHAR)
$(document).on("keyup", ".bs-searchbox input", function () {
    let keyword = $(this).val().trim().toLowerCase();
    if (keyword.length < 3) return;

    let selectEl = $(this).closest('.bootstrap-select').find('select');
    if (selectEl.length === 0) return;

    let selectId = "#" + selectEl.attr("id");

    if (keyword !== lastKeyword) {
        lastKeyword = keyword;
        searchParticipantAjax(keyword, selectId);
    }
});


// SEARCH EMPLOYEES (FULL MODE)
function searchParticipantAjax(keyword, selectId) {
    $.ajax({
        url: bs + ajax.url.get_employees + `?query=${encodeURIComponent(keyword)}&isLimit=true`,
        type: "GET",
        dataType: "json",

        success: function (resp) {
            if (resp.status !== "success") return;

            const employees = resp.collection || [];
            if (!Array.isArray(employeeCollection)) employeeCollection = [];

            employees.forEach(x => {

                // fallback ID
                if (!x.id && x.nik) x.id = x.nik;
                const val = x.id || x.nik;
                if (!val) return;

                // jika option belum ada → buat baru
                if ($(`${selectId} option[value='${val}']`).length === 0) {

                    const text = `${x.name} - ${x.department_name || ''}`;

                    const tokens = [
                        x.name,
                        x.department_name,
                        x.company_name,
                        x.nik,
                        x.nik_display,
                        x.email
                    ].filter(Boolean).join(" ").toLowerCase();

                    const dataObj = encodeURIComponent(JSON.stringify(x));

                    $(`${selectId}`).append(`
                        <option class="ajax-result"
                                value="${val}"
                                data-tokens="${tokens}"
                                data-obj="${dataObj}">
                            ${text}
                        </option>
                    `);
                }

                // MASUKKAN KE collection global kalau belum ada
                const exists = employeeCollection.some(e =>
                    String(e.id) === String(val) || String(e.nik) === String(val)
                );

                if (!exists) {
                    try {
                        employeeCollection.push(JSON.parse(JSON.stringify(x)));
                    } catch {
                        employeeCollection.push(x);
                    }
                }

            });

            // refresh selectpicker setelah update DOM
            $(`${selectId}`).selectpicker("refresh");
        }
    });
}

// HELPER
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}


function initFilterEmployee(tab = "organizer") {
    $(`#id_${tab}_employee_search`).empty();

    $(`#id_${tab}_employee_search`).append(`<option value="">All Employee</option>`);

    $.each(gEmployee, function (_, item) {
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.nik);

        $(`#id_${tab}_employee_search`).append(opt);
        select_enable();
    });
}

async function fetchSettingInvoiceText() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_setting_invoice_texts
        });

        if (data.status == "success") {
            globalStatusInvoice = data.collection;
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        errorAjax;
    }
    // globalStatusInvoice = [];
    // $.ajax({
    //     url : bs + "report/get/status-invoice",
    //     type : "GET",
    //     dataType: "json",
    //     beforeSend: function(){
    //         $('#id_loader').html('<div class="linePreloader"></div>');
    //     },
    //     success:function(data){
    //         if(data.status == "success"){
    //             globalStatusInvoice = data.collection;
    //             initRoom();
    //         }else{
    //             var msg = "Your session is expired, login again !!!";
    //             showNotification('alert-danger', msg,'top','center')
    //         }
    //         $('#id_loader').html('');
    //     },
    //     error: errorAjax
    // });
}

function getTimeFromMins(mins) {
    var totalMins = parseInt(mins, 10);

    if (isNaN(totalMins) || totalMins < 0) {
        return "0 minute";
    }

    var h = Math.floor(totalMins / 60);
    var m = totalMins % 60;
    var frm = "";

    if (h > 0) {
        frm += h + (h === 1 ? " hour" : " hours");
    }

    if (m > 0) {
        if (frm !== "") {
            frm += " ";
        }
        frm += m + (m === 1 ? " minute" : " minutes");
    }

    if (frm === "") {
        frm = "0 minute";
    }

    return frm;
}

function initialLoad() {
    gGlobalTabs = "roomusage";
    initGlobalData()
    initRoom();
    gGlobalTabs = "organizer";
    initGlobalData();
    filterOrganizer()
    gGlobalTabs = "attendees";
    initGlobalData();
    filterAttendees()

    gGlobalTabs = initialTab;
    initGlobalData();
}

function initTable(selector) {
    selector.DataTable();
}

function clearTable(selector) {
    if (selector != null) {
        selector.DataTable().destroy();
    }
}

function select_enable() {
    $('select').selectpicker("refresh");
    $('select').selectpicker("initialize");
}

function enable_datetimepicker() {
    $('.timepicker').bootstrapMaterialDatePicker({
        format: 'HH:mm',
        clearButton: true,
        date: false
    });
}

function loadingg(title = "", body = "") {
    Swal.fire({
        title: title,
        html: body,
        allowOutsideClick: false,
        onBeforeOpen: () => {
            Swal.showLoading()
        },
    });
}

function changeTabs(argument) {
    if (gGlobalTabs != argument) {
        gGlobalTabs = argument;
    }
}

function errorAjax(xhr, ajaxOptions, thrownError) {
    $('#id_loader').html('');
    if (ajaxOptions == "parsererror") {
        var msg = "Status Code 500, Error Server bad parsing";
        showNotification('alert-danger', msg, 'bottom', 'left')
    } else {
        var msg = "Status Code " + xhr.status + " Please check your connection !!!";
        showNotification('alert-danger', msg, 'bottom', 'left')
    }
}
