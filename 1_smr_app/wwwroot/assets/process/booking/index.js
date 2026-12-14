let bs;
let modules;
let employeeCollection;
let buildingCollection;
let roomCollection;
let capFacility;
let departmentCollection;
let pantryPackagesCollection;
let pantryPackageDetailCollection;
var bookings = [];


let isFormAjax = "";
let isFormAjaxReserve = "";
let isSubmittingReserve = false;
let pantryPackagesPromise = null;
let bookingListDependenciesPromise = null;
let modulesPromise = null;
let employeesPromise = null;
let buildingsPromise = null;
let facilitiesPromise = null;
let departmentsPromise = null;
let masterDataPromise = null;
let v1InitPromise = null;
let hasInitializedBookingTable = false;

// external attendess function
let gPartisipantManual = [];
let gEmployeesSelected = [];
let gEmployeesSelectedArray = [];
let gEmployeesRegistered = [];
let gEmployeePIC = "";

let tbldata;
var initialData = [];

let reservedTimes = [];
var gTimeSelectBookingRes = [];
var gRescheduleTimeSlider = null;
var gRescheduleTimePolicy = null;
var gRescheduleOriginalDuration = 30;
var gRescheduleDragSelection = null;
var gRescheduleHasDraft = false;

let isAdditionalPartisipantManualOpen = false;

const timepickerOptionsTodayFrom = {
    timeFormat: 'HH:mm',
    interval: 15,
    minTime: "00:00",
    maxTime: '23:45',
    defaultTime: getMinutesForNow(moment()).format("HH:mm"),
    startTime: getMinutesForNow(moment()).format("HH:mm"),
    dynamic: false,
    dropdown: true,
    scrollbar: true,
    change: function(time) {
        var dataFrom = getMinutesForNow(moment(time)).toDate();
        $('#id_book_filter_until').timepicker("setTime", dataFrom);
    }
};

$('#id_book_filter_from').on('focus', function () {
    adjustMinTimeForToday();
});

function adjustMinTimeForToday() {
    let selectedDate = $("#id_book_filter_when").val();  // format "YYYY-MM-DD" atau apapun
    let today = moment().format("YYYY-MM-DD");

    if (!selectedDate) return;

    if (selectedDate === today) {
        // Jika hari ini → jam tidak boleh mundur
        let now = moment().format("HH:mm");
        $('#id_book_filter_from').timepicker('option', 'minTime', now);
    } else {
        // Jika bukan hari ini → reset minTime
        $('#id_book_filter_from').timepicker('option', 'minTime', "00:00");
    }
}

const timepickerOptionsTodayUntil = {
    timeFormat: 'HH:mm',
    interval: 15,
    minTime: "00",
    maxTime: '23:45',
    defaultTime: getMinutesForNow(moment()).add(5, 'minutes').format("HH:mm"),
    startTime:  getMinutesForNow(moment()).format("HH:mm"),
    dynamic: false,
    dropdown: true,
    scrollbar: true,
}

const capSeats = {
    '1_5' : {text : "1-5", min : 1, max:5},
    '6_10' : {text : "6-10", min : 6, max:10},
    '11_20' : {text : "11-20", min : 11, max:20},
    '20' : {text : "20+", min : 20, max:null},
    '' : {text : "Any", min : 0, max:null},
}

let lastSelectedHost;

function ensureV1Initialized() {
    if (v1InitPromise != null) {
        return v1InitPromise;
    }

    init_datetimepicker_filter();
    init_date_book_filter();
    init_time_book_filter();
    runTooltip();

    v1InitPromise = Promise.all([
        init_modules(),
        init_master_data()
    ]);

    return v1InitPromise;
}

$(function () {
    bs = $('#id_baseurl').val();

    if (!$("#room-schedule-v1").hasClass("hidden")) {
        void ensureV1Initialized();
    }
});

function init_master_data() {
    if (masterDataPromise != null) {
        return masterDataPromise;
    }

    masterDataPromise = (async () => {
        try {
            $("#id_area_skeleton_loading").removeClass("hidden");

            await Promise.all([
                get_employees(),
                get_buildings(),
                get_facilities(),
                get_departments()
            ]);

            initialData = (employeeCollection || []).map(x => ({
                id: x.id,
                text: x.name + " - " + x.department_name
            }));
        } finally {
            $("#form-find-reserve").trigger("submit");
            void ensurePantryPackagesLoaded();
        }
    })();

    return masterDataPromise;
}

function ensurePantryPackagesLoaded() {
    if (!ajax.url.get_pantry_packages || (!$('#element_meeting_category').length && !$('#smr-v2-pantry-section').length)) {
        return Promise.resolve([]);
    }

    if (pantryPackagesPromise == null) {
        pantryPackagesPromise = get_pantry_packages();
    }

    return pantryPackagesPromise;
}

function ensureBookingListDependenciesLoaded() {
    if (bookingListDependenciesPromise == null) {
        bookingListDependenciesPromise = get_rooms();
    }

    return bookingListDependenciesPromise;
}

async function ensureBookingListInitialized() {
    await ensureBookingListDependenciesLoaded();

    if (!hasInitializedBookingTable) {
        init_table_booking_list();
        hasInitializedBookingTable = true;
        return;
    }

    reloadTable();
}

$('a[data-toggle="tab"]').on('shown.bs.tab', function (e) {
    let roomCategory = $(e.target).data("roomCategory");
    let target = $(e.target).attr("href");

    if (target === "#homepage") {
        void ensureBookingListInitialized();
        return;
    }

    if (roomCategory != undefined) {
        if (roomCategory == "trainingroom") {
            $("#section_id_book_filter_date_until").show();
        } else {
            $("#section_id_book_filter_date_until").hide();
        }

        // reset date until filter
        let startDate = $("#id_book_filter_when").val();
        let endDatePicker = $('#id_book_filter_date_until').data('daterangepicker');
        $('#id_book_filter_date_until').val(startDate);
        endDatePicker.setStartDate(startDate);
        endDatePicker.setEndDate(startDate);

        init_date_book_filter(roomCategory);

        $("#id_book_filter_room_category").val(roomCategory);

        $("#form-find-reserve").trigger("submit");
    }
    
});

$("#id_frm_crt_alocation_id").on("change", function () {
    const t = $(this);
    $("#id_frm_crt_alocation_name").val(t.find(":selected").text());
});

$("#id_frm_crt_meeting_category").on("change", function () {
    const t = $(this);
    get_pantry_package_detail(t.val());
});

// change organizer
$("#id_frm_crt_pic").on("change", function () {
    const t = $(this);

    genDepartmentFromPic(t.val());
    addInternalParticipantByHost(t.val());
});

$(document).on("keyup", ".inp_qty_package_detail", function () {
    const t = $(this);
    let row = t.parents("tr");
    let qty = t.val();
    let packageDetailID = row.data("pkgDetailId");
    
    $.each(pantryPackageDetailCollection, function (key, item) { 
        if (item.id == packageDetailID) {
            pantryPackageDetailCollection[key]["qty"] = parseInt(qty);
        }
    });
});

$(document).on("keyup", ".inp_note_package_detail", function () {
    const t = $(this);
    let row = t.parents("tr");
    let note = t.val();
    let packageDetailID = row.data("pkgDetailId");
    
    $.each(pantryPackageDetailCollection, function (key, item) { 
        if (item.id == packageDetailID) {
            pantryPackageDetailCollection[key]["note"] = note;
        }
    });
});

$("#form-find-reserve").submit(function(event) {
    event.preventDefault();
    if (isFormAjax != "") {
        isFormAjax.abort();
    }
    
    const form = $(this);

    // let formData = new FormData(form[0]);

    // console.log(formData);
    // console.log(form.serialize());


    isFormAjax = $.ajax({
        type: "GET",
        contentType: "application/json; charset=utf-8",
        dataType: "json",
        url: bs + ajax.url.get_available_rooms,
        data: form.serialize(),
        beforeSend: function() {
            $("#id_area_booking_ad_room").empty();
            $("#id_area_skeleton_loading").removeClass("hidden");
        },
        success: function (data) {
            if (data.status == "success")
            {
                renderRoomCard(data.collection);
            } else {
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        },
        error: errorAjax,
        complete: function() {
            $("#id_area_skeleton_loading").addClass("hidden");
            
            // show tooltips
            runTooltip();
        }
    });
});

$("#id_frm_crt").submit(function(event) {
    event.preventDefault();

    if (isFormAjaxReserve != "") {
        isFormAjaxReserve.abort();
    }
    
    const form = $(this);
    let data = form.serializeArray();

    data.push({name: "device", value: "web"});

    if (gPartisipantManual.length > 0) {
        $.each(gPartisipantManual, function (_, item) {
            // company // email // name // position
            data.push({name: "external_attendees[]", value: JSON.stringify(item)});
        });
    }

    if (gEmployeesSelected.length > 0)  {
        $.each(gEmployeesSelectedArray, function (_, item) { 
            let d = {
                id: item.id,
                nik: item.nik,
                company: item.company_name,
                email: item.email,
                name: item.name,
                position: item.department_name,
                is_vip: item.is_vip
            };

            data.push({name: "internal_attendees[]", value: JSON.stringify(d)});
        });
    }

    if (pantryPackageDetailCollection != null) {
        $.each(pantryPackageDetailCollection, function (_, item) { 
            let d = {
                menu_id: item.id,
                pantry_id: item.pantry_id,
                qty: item.qty,
                note: item.note,
            }
            data.push({name: "menu_items[]", value: JSON.stringify(d)});
        });
    }

    // Trigger HTML5 validity.
    var reportValidity = form[0].reportValidity();

    if(reportValidity) {
        if (isSubmittingReserve) {
            return;
        }

        isFormAjaxReserve = $.ajax({
            type: "POST",
            // contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.post_create_booking,
            // data: objectify_form(form.serializeArray()),
            // data: form.serialize(),
            data: $.param(data),
            beforeSend: function()
            {
                isSubmittingReserve = true;
                $('#id_loader').html('<div class="linePreloader"></div>');
                $('#id_btn_crt_submit_booking').attr('disabled', true);
                disableAllForm();
            },
            success: function (data) {
                $('#id_loader').html('');
                enabledAllForm();
                if (data.status == "success") {
                    onButtonBack();
                    reloadTable();
                    tabToIndex(1); // to booking list
                } else {
                    var msg = "Your session is expired, login again !!!";
                    if (data.msg != undefined || data.msg != "") {
                        msg = data.msg;
                    }
                    
                    if (data.msg.includes("Orders per item exceed")) {
                        $('.inp_qty_package_detail').css('border', '1px solid red');

                        setTimeout(() => {
                            $('.inp_qty_package_detail').css('border', '');
                        }, 4000);
                    } else {
                        showNotification('alert-danger', msg, 'top', 'center');
                    }
                }
            },
            error: errorAjax,
            complete: function(data) {
                isSubmittingReserve = false;
                $('#id_btn_crt_submit_booking').attr('disabled', false);
                enabledAllForm();
            }
        });
    }
});

$("#id_schedule_search").click(function (e) { 
    e.preventDefault();
    reloadTable();
});

$("#id_frm_crt_timestart").change(function (e) { 
    e.preventDefault();
    let val = $(this).val();

    let times = generateTimes(moment(val, "HH:mm"));
    generateOptTime("#id_frm_crt_timeend", times, reservedTimes, val);
});

$('#frm_reschedule').submit(function(e) {
    e.preventDefault();
    if (!gRescheduleHasDraft) {
        Swal.fire('Attention !!!', 'Click and drag on the calendar to create a new schedule first.', 'warning');
        return false;
    }
    var bs = $('#id_baseurl').val();
    var form = $('#frm_reschedule').serialize();
    var dtt = $('#id_frm_res_date').val();
    var unixTimeStart = moment($('#id_frm_res_start_input').val()).format('X');
    var unixTimeEnd = moment($('#id_frm_res_end_input').val()).format('X');
    var selectedRangeError = rescheduleRangeError(
        rescheduleClockMinutes($('#id_frm_res_start_input').val()),
        rescheduleClockMinutes($('#id_frm_res_end_input').val())
    );


    // console.log($('#id_frm_res_start_input').val())
    if ($('#id_frm_res_date').val() == "") {
        Swal.fire('Attention !!!', 'Date coloumn cannot be empty!', 'warning')
        // showNotification('alert-danger', "Date coloumn cannot be empty",'top','center')
        $('#id_frm_res_date_dummy').focus();
        return false;
    } else if ($('#id_frm_res_start_input').val() == "" || $('#id_frm_res_end_input').val() == "") {
        Swal.fire('Attention !!!', 'Please selected the time!', 'warning')
        // showNotification('alert-danger', "Please selected the time",'top','center')
        return false;
    } else if (unixTimeStart > unixTimeEnd || unixTimeStart == unixTimeEnd) {
        Swal.fire('Attention !!!', 'Start time must to be more than Finish time, or start & finish time cannot be equal!', 'warning')
        // showNotification('alert-danger', "Start time must to be more than Finish time, or start & finish time cannot be equal.",'top','center')
        return false;
    } else if (selectedRangeError) {
        Swal.fire('Attention !!!', selectedRangeError, 'warning')
        return false;
    }
    if ($('#id_frm_res_date_dummy').val() == "") {

        Swal.fire('Attention !!!', 'Please select a date ', 'warning')
        return false;
    }
    Swal.fire({
        title: 'Confirmation?',
        text: "Are you sure to reschedule this meeting? ",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Reschedule Meeting !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            $.ajax({
                // url: bs + "booking/post/rebook",
                url: bs + ajax.url.post_reschedule_booking,
                type: "post",
                dataType: "json",
                data: form,
                beforeSend: function() {
                    $('#id_loader').html('<div class="linePreloader"></div>');
                    Swal.fire({
                        title: 'Please Wait !',
                        html: 'Process saving',
                        allowOutsideClick: false,
                        onBeforeOpen: () => {
                            Swal.showLoading()
                        },
                    });
                },
                success: function(data) {
                    Swal.close();
                    $('#id_loader').html('');
                    if (data.status == "success") {
                        showNotification('alert-success', "Success: rescheduled booking", 'top', 'center')
                        $('#id_mdl_reschedule').modal('hide')
                        Swal.fire({
                            title: 'Message',
                            text: "Your schedule of meeting success to save ",
                            type: "warning",
                            showCancelButton: false,
                            allowOutsideClick: false,
                            confirmButtonColor: '#3085d6',
                            cancelButtonColor: '#d33',
                            confirmButtonText: 'Close !',
                            cancelButtonText: 'Close !',
                            reverseButtons: true
                        }).then((result) => {
                            if (result.value) {
                                window.location.reload();
                            } else {

                            }
                        })
                    } else {
                        var msg = "Your session is expired, login again !!!";
                        showNotification('alert-danger', msg, 'top', 'center')
                    }
                },
                error: errorAjax
            })
        } else { }
    });
});

// Get API
function init_modules() {
    if (modulesPromise != null) {
        return modulesPromise;
    }

    modulesPromise = (async () => {
        try {
            var data = await get_modules(
                "module_pantry",
                "module_automation",
                "module_price",
                "module_int_365",
                "module_int_google",
                "module_room_advance",
                "module_user_vip"
            );
            
            if (data.status == "success")
            {
                modules =  data.collection;
            } else {
                modulesPromise = null;
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        } catch (err) {
            modulesPromise = null;
            // console.log(err);
            errorAjax;
        }
    })();

    return modulesPromise;
}

function get_employees () {
    if (Array.isArray(employeeCollection)) {
        return Promise.resolve(employeeCollection);
    }
    if (employeesPromise != null) {
        return employeesPromise;
    }

    employeesPromise = (async () => {
        try {
            var data = await $.ajax({
                type: "Get",
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                url: bs + ajax.url.get_employees + `?isLimit=true`
            });

            if (data.status == "success")
            {
                employeeCollection =  data.collection;

                init_employee_filter();
                init_pic_reserve_form();
                init_internal_attendees_reverse_form();
            } else {
                employeesPromise = null;
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        } catch (err) {
            employeesPromise = null;
            // console.log(err);
            errorAjax;
        }
    })();

    return employeesPromise;
}

function get_buildings() {
    if (Array.isArray(buildingCollection)) {
        return Promise.resolve(buildingCollection);
    }
    if (buildingsPromise != null) {
        return buildingsPromise;
    }

    buildingsPromise = (async () => {
        try {
            var data = await $.ajax({
                type: "Get",
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                url: bs + ajax.url.get_buildings
            });

            if (data.status == "success")
            {
                buildingCollection =  data.collection;

                init_building_filter();
                init_location_filter();
            } else {
                buildingsPromise = null;
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        } catch (err) {
            buildingsPromise = null;
            // console.log(err);
            errorAjax;
        }
    })();

    return buildingsPromise;
}

function get_rooms() {
    if (Array.isArray(roomCollection)) {
        return Promise.resolve(roomCollection);
    }
    if (bookingListDependenciesPromise != null) {
        return bookingListDependenciesPromise;
    }

    bookingListDependenciesPromise = (async () => {
        try {
            var data = await $.ajax({
                type: "Get",
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                url: bs + ajax.url.get_rooms
            });

            if (data.status == "success")
            {
                roomCollection =  data.collection;

                init_room_filter();
            } else {
                bookingListDependenciesPromise = null;
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        } catch (err) {
            bookingListDependenciesPromise = null;
            // console.log(err);
            errorAjax;
        }
    })();

    return bookingListDependenciesPromise;
}

function get_facilities() {
    if (Array.isArray(capFacility)) {
        return Promise.resolve(capFacility);
    }
    if (facilitiesPromise != null) {
        return facilitiesPromise;
    }

    facilitiesPromise = (async () => {
        try {
            var data = await $.ajax({
                type: "Get",
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                url: bs + ajax.url.get_facilities
            });

            if (data.status == "success")
            {
                capFacility =  data.collection;

                init_capability_filter();
            } else {
                facilitiesPromise = null;
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        } catch (err) {
            facilitiesPromise = null;
            // console.log(err);
            errorAjax;
        }
    })();

    return facilitiesPromise;
}

function get_departments() {
    if (Array.isArray(departmentCollection)) {
        return Promise.resolve(departmentCollection);
    }
    if (departmentsPromise != null) {
        return departmentsPromise;
    }

    departmentsPromise = (async () => {
        try {
            var data = await $.ajax({
                type: "Get",
                contentType: "application/json; charset=utf-8",
                dataType: "json",
                url: bs + ajax.url.get_departments
            });

            if (data.status == "success")
            {
                departmentCollection =  data.collection;

                init_alocation_reserve_form();
            } else {
                departmentsPromise = null;
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center');
            }
        } catch (err) {
            departmentsPromise = null;
            // console.log(err);
            errorAjax;
        }
    })();

    return departmentsPromise;
}

async function get_pantry_packages() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_pantry_packages
        });

        if (data.status == "success")
        {
            pantryPackagesCollection =  data.collection;

            // init_meeting_category_reserve_form();
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

async function get_pantry_package_detail(pantryPackageId) {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_pantry_details + pantryPackageId
        });

        if (data.status == "success")
        {
            let collection  = data.collection
            let detail = [];

            $.each(collection.detail, function (_, item) { 
                detail.push({
                    id: item.id,
                    pantry_id: item.pantry_id,
                    name: item.name,
                    // note: item.note,
                    note: "",
                    description: item.description,
                    qty: gPartisipantManual.length + gEmployeesSelectedArray.length,
                });
            });

            pantryPackageDetailCollection =  detail;

            genPantryDetail();
            
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
} 


// Booking list filter
function init_datetimepicker_filter() {
    $('.input-group #id_schedule_daterange_search').daterangepicker({
        "showWeekNumbers": true,
        "showISOWeekNumbers": true,
        "opens": "center",
        "drops": "down",

        ranges: {
            'Today': [moment(), moment()],
            'Yesterday': [moment().subtract(1, 'days'), moment().subtract(1, 'days')],
            'Last 7 Days': [moment().subtract(6, 'days'), moment()],
            'Last 30 Days': [moment().subtract(29, 'days'), moment()],
            'This Month': [moment().startOf('month'), moment().endOf('month')],
            'Last Month': [moment().subtract(1, 'month').startOf('month'), moment().subtract(1, 'month').endOf('month')]
        },
        "alwaysShowCalendars": true,
    }, function(start, end, label) {
        // console.log(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'))
        // init(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'))
        // console.log('New date range selected: ' + start.format('YYYY-MM-DD') + ' to ' + end.format('YYYY-MM-DD') + ' (predefined range: ' + label + ')');
    });
}

function init_employee_filter() {

    $("#id_schedule_employee_search").empty();

    $("#id_schedule_employee_search").append(`<option value="">All Organizer</option>`);

    $.each(employeeCollection, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name} - ${item.department_name}`);
        // $(opt).val(item.department_id);
        // $(opt).val(item.id);
        $(opt).val(item.name);

        $("#id_schedule_employee_search").append(opt);
        select_enable();
    });
}

function init_building_filter() {
    $("#id_schedule_building_search").empty();

    $("#id_schedule_building_search").append(`<option value="">All Building</option>`);
    
    $.each(buildingCollection, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.id);
        
        $("#id_schedule_building_search").append(opt);
        select_enable();
    });
}

function init_room_filter() {
    $("#id_schedule_room_search").empty();
    
    $("#id_schedule_room_search").append(`<option value="">All Room</option>`);

    $.each(roomCollection, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.radid);
        
        $("#id_schedule_room_search").append(opt);
        select_enable();
    });
}

// Find & reverse a room filter
function init_location_filter() {
    $("#id_book_filter_location").empty();

    $("#id_book_filter_location").append(`<option value="">All Location</option>`);
    
    $.each(buildingCollection, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.id);
        
        $("#id_book_filter_location").append(opt);
        select_enable();
    });
}

function init_date_book_filter(roomType = "room")
{
    if ($('#id_book_filter_when').data('daterangepicker') != undefined) {
        $('#id_book_filter_when').data('daterangepicker').remove(); // Remove the existing instance
    }
    if ($('#id_book_filter_date_until').data('daterangepicker') != undefined) {
        $('#id_book_filter_date_until').data('daterangepicker').remove(); // Remove the existing instance
    }

    let opt = {
        singleDatePicker: true,
        showDropdowns: true,
        minDate: moment(),
        drops: "auto",
        locale: {
            // format: 'DD MMM YYYY'
            format: 'YYYY-MM-DD'
        },
        isInvalidDate: function(date) {
            // if (roomType == "noroom" || roomType == "room") {
            //     return date.day() === 0 || date.day() === 6;
            // }
        }
        // minYear: 1901,
        // maxYear: parseInt(moment().format('YYYY'),10),
    };

    let optUntil = {
        singleDatePicker: true,
        showDropdowns: true,
        minDate: moment(),
        drops: "auto",
        locale: {
            // format: 'DD MMM YYYY'
            format: 'YYYY-MM-DD'
        },
    };

    // if (app.auth.level == "2") {
        // if (roomType == "noroom" || roomType == "room") {
        //     opt["minDate"] = moment();
        //     opt["maxDate"] = moment().add(3, 'days');
        // } else if (roomType == "trainingroom") {
        //     optUntil["minDate"] = moment($('#id_book_filter_when').val());
        //     optUntil["maxDate"] = moment($('#id_book_filter_when').val()).add(1, 'year');
        // }
        if (roomType == "trainingroom") {
            optUntil["minDate"] = moment($('#id_book_filter_when').val());
            optUntil["maxDate"] = moment($('#id_book_filter_when').val()).add(1, 'year');
        }
    // }

    $("#id_book_filter_when").daterangepicker(opt, function(start, end, label) {
         // Ensure the format is consistent
        $("#id_book_filter_when").val(start.format('YYYY-MM-DD'));
    });

    $("#id_book_filter_when").on('apply.daterangepicker', function(ev, picker) {
        let startDate = picker.startDate;
        let endDatePicker = $('#id_book_filter_date_until').data('daterangepicker');
        // endDatePicker.minDate = startDate.add(1, 'days'); // Ensure end date is later than start date
        endDatePicker.setStartDate(startDate);
        endDatePicker.setEndDate(startDate);
        endDatePicker.minDate = startDate;

        if (roomType == "trainingroom") {
            let maxEndDate = startDate.clone().add(1, 'year');
            endDatePicker.maxDate = maxEndDate;
        }
        endDatePicker.updateView();

        // Update id_book_filter_date_until to match the new start date
        $(this).val(startDate.format('YYYY-MM-DD'));
        $('#id_book_filter_date_until').val(startDate.format('YYYY-MM-DD'));
        // $('#id_book_filter_date_until').val("");
    });

    $("#id_book_filter_date_until").daterangepicker(optUntil, function(start, end, label) {
        // Ensure the format is consistent
        $("#id_book_filter_date_until").val(start.format('YYYY-MM-DD'));
    });
}

function init_time_book_filter() {
    $('#id_book_filter_from').timepicker(timepickerOptionsTodayFrom);
    $('#id_book_filter_until').timepicker(timepickerOptionsTodayUntil);
}

function init_capability_filter() {
    let htfac = genegrate_cap_facilities("");
    let htseats = genegrate_cap_seats("");

    tippy($("#id_book_filter_capabilities")[0],{
        theme: 'light',
        // hideOnClick: false,
        allowHTML: true,
        trigger: 'click',
        interactive: true,
        animation: 'fade',
        placement: 'auto',
        zIndex: 9999,
        content: `
        <div class="row" style="width: 300px;">
            <div class="col-xs-6">
                <h5>Facilities</h5>
                ${htfac}
            </div>
            <div class="col-xs-6">
                <h5>Seats</h5>
                ${htseats}
            </div>
        </div>`,
        // content: `<span>test</test>`
    });
}

function generateTimes(startTime = moment().startOf('day'), intervalMinutes = 5)
{
    let times = [];
    
    let endTime = moment().endOf('day'); // 23:59
    
    while (startTime.isBefore(endTime)) {
        times.push(startTime.format('HH:mm'));
        startTime.add(intervalMinutes, 'minutes');
    }
    
    return times;
}

function generateOptTime(id, times = [], disableTimes = [], selected = "") {
    $(id).empty();
    let isSelectedCount = 0;

    // Ambil tanggal dari formFilter langsung
    let formFilter = objectify_form($("#form-find-reserve").serializeArray());
    let sDate = formFilter["book_filter_date"];
    const today = new Date();
    const isToday = sDate === today.toISOString().slice(0, 10); // yyyy-mm-dd
    const nowMinutes = today.getHours() * 60 + today.getMinutes();

    $.each(times, function (_, item) {
        // ambil jam dan menit dari item
        const [hour, minute] = item.split(":").map(Number);
        const itemMinutes = hour * 60 + minute;

        // skip jika waktu sudah lewat hari ini
        if (isToday && itemMinutes <= nowMinutes) {
            return; // skip item
        }

        // skip jika waktu sudah dibooking (disableTimes)
        if (disableTimes.includes(item)) {
            return; // skip item
        }

        var opt = document.createElement("option");
        var isSelected = false;

        // tentukan selected
        if (selected != "") {
            isSelected = item == selected;
        } else {
            if (isSelectedCount === 0) {
                isSelected = true;
                isSelectedCount = 1;
            }
        }

        $(opt).text(item);
        $(opt).attr("value", item);
        if (isSelected) {
            $(opt).attr("selected", "selected");
        }

        $(id).append(opt);
    });

    $(id).selectpicker("refresh");
}

function init_time_reserve_form(date, from, to, disableTimes = [])
{
    let now = getMinutesForNow(moment());
    // let times = generateTimes(now);
    let times = generateTimes();

    from = from == "" ? getMinutesForNow(moment()).format("HH:mm") : from.trim();
    to = to == "" ? getMinutesForNow(moment()).format("HH:mm") : to.trim();

    // let fromTimes = generateTimes(getMinutesForNow(moment()));
    // generateOptTime("#id_frm_crt_timestart", times, disableTimes);
    // generateOptTime("#id_frm_crt_timestart", times, disableTimes, now.format("HH:mm"));
    generateOptTime("#id_frm_crt_timestart", times, disableTimes, from);
    
    // let toTimes = generateTimes(getMinutesForNow(moment()).add(5, "minutes"));
    // generateOptTime("#id_frm_crt_timeend", times, disableTimes);
    generateOptTime("#id_frm_crt_timeend", times, disableTimes, to);
}

function init_time_reserve_form_old(date, from, to, disableTimes = []) {
    // console.log(disableTimes);
    let optFrom = timepickerOptionsTodayFrom;
    let optUntil = timepickerOptionsTodayUntil;

    // optFrom["defaultTime"] = `00:00:00`;
    // optFrom["startTime"] = getMinutesForNow(moment(`${date} 00:00:00`, 'YYYY-MM-DD HH:mm')).format("HH:mm");
    // optFrom["defaultTime"] = `${from}:00`;
    // optFrom["startTime"] = getMinutesForNow(moment(`${date} ${from}:00`, 'YYYY-MM-DD HH:mm')).format("HH:mm");
    optFrom["scrollbar"] = false;
    optFrom["change"] =  function(time) {
        var dataFrom = getMinutesForNow(moment(time)).toDate();
        $('#id_frm_crt_timeend').timepicker("setTime", dataFrom);
    }
    optFrom["disableTimeRanges"] = [disableTimes];
    
    
    optUntil["scrollbar"] = false;
    optUntil["disableTimeRanges"] = [disableTimes];
    // optUntil["defaultTime"] = `${to}:59`;
    // optUntil["startTime"] = getMinutesForNow(moment(`${date} ${to}:59`, 'YYYY-MM-DD HH:mm')).format("HH:mm");
    // optUntil["defaultTime"] = `23:59:59`;
    // optUntil["startTime"] = getMinutesForNow(moment(`${date} 23:59:59`, 'YYYY-MM-DD HH:mm')).format("HH:mm");

    // $('#id_frm_crt_timestart').timepicker(optFrom);
    $('#id_frm_crt_timeend').timepicker(optUntil);

    let setStart = moment(`${date} ${from}:00`, 'YYYY-MM-DD HH:mm').toDate();
    // $('#id_frm_crt_timestart').timepicker("setTime", setStart);
    
    let setEnd = moment(`${date} ${to}:59`, 'YYYY-MM-DD HH:mm').toDate();
    $('#id_frm_crt_timeend').timepicker("setTime", setEnd);
}

function init_pic_reserve_form() {
    $("#id_frm_crt_pic").empty();

    let employeeByAuth = employeeCollection.filter(emp =>
        emp.id === app.auth.nik || emp.nik === app.auth.nik
    );

    if (app.auth.level == "2" && employeeByAuth.length > 0) {
        $.each(employeeByAuth, function (_, item) { 
            let opt = document.createElement("option");
    
            $(opt).text(`${item.name}`);
            // $(opt).val(item.department_id);
            $(opt).val(item.id);

            $(opt).attr("selected", true);
    
            $("#id_frm_crt_pic").append(opt);
            select_enable();
            $("#id_frm_crt_pic").trigger("change");
        });
    } else {
        $.each(employeeCollection, function (_, item) { 
            let opt = document.createElement("option");
    
            $(opt).text(`${item.name}`);
            // $(opt).val(item.department_id);
            $(opt).val(item.id);
    
            $("#id_frm_crt_pic").append(opt);
            select_enable();
        });
    }
}

function init_alocation_reserve_form() {
    $("#id_frm_crt_alocation_id").empty();

    $.each(departmentCollection, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        // $(opt).val(item.department_id);
        $(opt).val(item.id);

        $("#id_frm_crt_alocation_id").append(opt);
        select_enable();
    });
}

function init_meeting_category_reserve_form() {
    const $select = $("#id_frm_crt_meeting_category");
    $select.empty();

    $select.append($('<option>', {
        value: "",
        text: "-- Select Package --" 
    }));

    let pantryFilters = filterPantryByDays();

    $.each(pantryFilters, function (_, item) { 
        let opt = document.createElement("option");
        $(opt).text(`${item.name}`);
        $(opt).val(item.id);
        $select.append(opt);
    });

    select_enable();
}

function filterPantryByDays() {
    let formFilter = objectify_form($("#form-find-reserve").serializeArray());

    let sDate = formFilter["book_filter_date"]; // "2025-12-03"
    let bookingDate = moment(sDate, "YYYY-MM-DD");

    // Hari ini
    let today = moment().startOf("day");

    // Hitung selisih hari
    let diffDays = bookingDate.diff(today, "days"); // integer

    const packages = Array.isArray(pantryPackagesCollection) ? pantryPackagesCollection : [];
    let filtered = packages.filter(pkg => {
        let days = pkg?.pantry?.days ?? 0;

        console.log("diffDays:", diffDays, "days:", days, "sDate:", sDate);

        // tampil jika selisih >= pantry.days
        return diffDays >= days;
    });

    return filtered;
}

function init_internal_attendees_reverse_form() {
    $("#id_frm_crt_participant").empty();

    $.each(employeeCollection, function (_, item) { 
        let opt = document.createElement("option");
        $(opt).text(`${item.name} - ${item.department_name}`);
        $(opt).val(item.id);
        $("#id_frm_crt_participant").append(opt);
    });

    $('#id_frm_crt_participant').selectpicker("refresh");
}

let lastKeyword = "";

$(document).on("keyup", ".bs-searchbox input", function () {
    let keyword = $(this).val().trim().toLowerCase();
    if (keyword.length < 3) return;

    console.log("keyword:", keyword);

    let selectEl = $(this).closest('.bootstrap-select').find('select');

    if (selectEl.length === 0) {
        console.warn("Original SELECT element not found");
        return;
    }

    if (selectEl.hasClass("smr-remote-employee")) return;

    let selectId = "#" + selectEl.attr("id");

    if (selectId === "#id_frm_crt_pic" && app.auth.level == "2") {
        $(this).prop("disabled", true);    // disable search
        $(this).val("");                   // kosongkan input
        return;
    }

    if (keyword !== lastKeyword) {
        lastKeyword = keyword;
        searchParticipantAjax(keyword, selectId);
    }
});



$('#id_frm_crt_participant').on('changed.bs.select', function (e) {
    let vals = $(this).val() || [];

    // Cegah host di-uncheck → paksa tetap selected
    if (lastSelectedHost && !vals.includes(lastSelectedHost)) {
        vals.push(lastSelectedHost);    // tambahkan kembali
        $(this).selectpicker('val', vals); 
        $(this).selectpicker('refresh');
    }

    // Lanjut proses normal (sinkronisasi)
    gEmployeesSelected = Array.from(new Set(vals.map(v => v.toString())));

    gEmployeesSelectedArray = [];
    gEmployeesSelected.forEach(val => {
        let emp = employeeCollection.find(x => (x.id == val || x.nik == val));

        if (!emp) {
            const opt = $(`#id_frm_crt_participant option[value='${val}']`);
            const raw = opt.attr('data-obj');
            if (raw) {
                try { emp = JSON.parse(decodeURIComponent(raw)); } catch (e) { }
            }
        }

        if (emp) gEmployeesSelectedArray.push(emp);
    });

    reloadPartisipantSelected();
    reloadPartisipant();
});

function searchParticipantAjax(keyword, selectId) {
    $.ajax({
        url: bs + ajax.url.get_employees + `?query=${encodeURIComponent(keyword)}&isLimit=true`,
        type: "GET",
        dataType: "json",
        success: function (resp) {
            if (resp.status !== "success") return;

            let employees = resp.collection;

            // pastikan employeeCollection terinisialisasi
            if (!Array.isArray(employeeCollection)) employeeCollection = [];

            employees.forEach(function (x) {
                // pastikan id ada (fall back ke nik)
                if (!x.id && x.nik) x.id = x.nik;

                const val = x.id || x.nik;
                if (!val) return; // skip kalau nggak ada identifier

                // jika option belum ada → tambah option
                if ($(`${selectId} option[value='${val}']`).length === 0) {

                    // TAMPIL: name + department (company disembunyikan)
                    const text = `${x.name} - ${x.department_name || ''}`;

                    // SEARCH: semua field termasuk company_name (masuk ke data-tokens)
                    const tokens = [
                        x.name,
                        x.department_name,
                        x.company_name,  // searchable, tidak ditampilkan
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

                // --- penting: sinkron ke employeeCollection agar nanti bisa dipakai lookup ---
                const exists = employeeCollection.some(e =>
                    String(e.id) === String(val) || String(e.nik) === String(val)
                );

                if (!exists) {
                    // tambahkan salinan (untuk menghindari referensi ke object yang tak terduga)
                    try {
                        employeeCollection.push(JSON.parse(JSON.stringify(x)));
                    } catch (err) {
                        employeeCollection.push(x);
                    }
                }
            });

            // refresh selectpicker setelah perubahan DOM & collection
            $(`${selectId}`).selectpicker("refresh");
        }
    });
}

// helper untuk keamanan (escape)
function escapeHtml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function genegrate_cap_facilities(value = "") {
    var ht =``;
    var v = value.split("#")
    for(var x in capFacility){
        var ck = '';
        if(v.includes(capFacility[x].id) == true){ck = "checked"}
        ht += `
            <input 
                value="${capFacility[x].id}"
                name="book_filter_cap_facilities[]"
                type="checkbox" 
                id="id_book_filter_cap_fac_${capFacility[x].id}" 
                class="filled-in chk-col-green filter_ck_cap_fac" 
                ${ck} />
            <label for="id_book_filter_cap_fac_${capFacility[x].id}" style="margin-bottom: 6px;">${capFacility[x].name}</label>
            <br>
        `;
    }
    return ht;
}

function genegrate_cap_seats(value = "") {
    var ht =``;
    for(var x in capSeats){
        var ck = '';
        if(value == x){ck = "checked"}
        ht += `
            <input 
                value="${x}" 
                name="book_filter_cap_seat"
                type="radio" 
                id="id_book_filter_cap_seat_${x}" 
                class="radio-col-blue filter_ck_cap_seats" 
                ${ck}/>
            <label for="id_book_filter_cap_seat_${x}">${capSeats[x].text}</label>
            <br>
        `;
    }
    return ht;
}

function select_enable() {
    $('select').selectpicker("refresh");
    $('select').selectpicker("initialize");
}

function getMinutesForNow(nowtime){
    var f = nowtime.format("mm") - 0;
    var f2 = nowtime.format("YYYY-MM-DD HH:")+"00:00";
    var formatth =  moment(f2);
    if(f == 0 ){
        return formatth.add(15, 'minutes');
    }else if(f < 15 ){
        return formatth.add(30, 'minutes');
    }else if(f == 15 ){
        return nowtime.add(15, 'minutes');
    }else if(f > 15 && f < 30 ){
        return formatth.add(30, 'minutes');
    }else if(f > 30 && f < 45){
        return formatth.add(60, 'minutes');
    }else if(f == 30 ){
        return nowtime.add(15, 'minutes');
    }else if(f == 45   ){
        return nowtime.add(15, 'minutes');
    }else if(f > 45 && f <= 59 ){
        return formatth.add(75, 'minutes');
    }else{
        return formatth.add(15, 'minutes');
    }
}

function errorAjax(xhr, ajaxOptions, thrownError) {
    Swal.close();
    $('#id_loader').html('');
    if (ajaxOptions != "abort") {
        if (ajaxOptions == "parsererror") {
            var msg = "Status Code 500, Error Server bad parsing";
            showNotification('alert-danger', msg, 'bottom', 'left')
        } else {
            var msg = "Status Code " + xhr.status + " Please check your connection !!!";
            showNotification('alert-danger', msg, 'bottom', 'left')
        }
    }
}

function renderRoomCard(data) {
    if (data.length > 0) {
        $.each(data, function (_, item) {
            let card = roomCard;
            let days = "";
            if (item.work_day != null && item.work_day.length > 0) {
                days = item.work_day.join(", ");
            }

            card = card.replace("%room_id%", item.radid);
            card = card.replace("%room_image%", item.image);
            // card = card.replace("%room_image%", item.image2);
            card = card.replace("%room_name%", item.name);
            card = card.replace("%room_building%", `${item.building_name} / ${item.name}`);
            card = card.replace("%room_capacity%", item.capacity);
            card = card.replace("%work_hours%", item.work_start + " - " + item.work_end);
            card = card.replace("%work_days%", days);

            $("#id_area_booking_ad_room").append(card);

            $(`#room-card-${item.radid}`).data("roomCardData", item);
        });
    } else {
        $("#id_area_booking_ad_room").append(`
            <div class="col-12 text-center">
                <h5>No rooms available matching your search criteria.</h5>
            </div>
        `);
    }
}

async function onReserveRoom(_this)
{
    $('.page-loader-wrapper').fadeIn();

    setTimeout(async function () { 
        let t = $(_this);
    
        let room = t.data("roomCardData");
        // console.log(room);

        let formFilter = objectify_form($("#form-find-reserve").serializeArray());
        // console.log(formFilter);

        let rCategory = formFilter["book_filter_room_category"] == "room" ? "general" : formFilter["book_filter_room_category"];
        let sDate = formFilter["book_filter_date"];
        let eDate = formFilter["book_filter_date_until"];
        if (rCategory == "trainingroom") {
            sDateFormatted = moment(sDate).format("DD MMM YYYY");
            if (sDate == eDate) {
                $("#id_frm_crt_room_date").text(`(${sDateFormatted})`);
            } else {
                eDateFormatted = moment(eDate).format("DD MMM YYYY");
                $("#id_frm_crt_room_date").text(`(${sDateFormatted} - ${eDateFormatted})`);
            }
        } else {
            sDateFormatted = moment(sDate).format("DD MMM YYYY");
            $("#id_frm_crt_room_date").text(`(${sDateFormatted})`);
        }

        reservedTimes = room.reserved_times;

        $("#id_frm_crt_room_name").text(room.name);
        $("#id_frm_crt_booking_type").val(formFilter["book_filter_room_category"] == "room" ? "general" : formFilter["book_filter_room_category"]);
        $("#id_frm_crt_date").val(formFilter["book_filter_date"]);
        $("#id_frm_crt_date_until").val(formFilter["book_filter_date_until"]);
        $("#id_frm_crt_room_id").val(room.radid);

        init_time_reserve_form(
            formFilter["book_filter_date"],
            formFilter["book_filter_time_from"], 
            formFilter["book_filter_time_until"],
            reservedTimes
        );

        await ensurePantryPackagesLoaded();

        init_pic_reserve_form();
        init_alocation_reserve_form();
        init_meeting_category_reserve_form();
        
        tabsChangeTo("disabled");
        $("#id_area_find_room").addClass("hidden");
        $("#id_area_booklist").addClass("hidden");
        $("#id_area_reserve_room").removeClass("hidden");
        $('.page-loader-wrapper').fadeOut(); 
    }, 500);
}

function onButtonBack() {
    clearReserveRoom();
    enabledAllForm();

    // clear attendees
    gPartisipantManual = [];
    gEmployeesSelected = [];
    gEmployeesSelectedArray = [];
    gEmployeePIC = "";

    reloadPartisipantManual();
    reloadPartisipant();
    reloadPartisipantSelected();

    // clear pantry detail
    pantryPackageDetailCollection = [];
    genPantryDetail();

    // close book / reverse page
    tabsChangeTo("enabled");
    $("#id_area_reserve_room").addClass("hidden");
    $("#id_area_find_room").removeClass("hidden");
    $("#id_area_booklist").removeClass("hidden");
    $("#id_btn_crt_submit_booking").removeClass("hidden");
    $(".add-attendance-section").removeClass("hidden");

    reservedTimes = [];

    let roomCategory = $(".nav-tabs").find('li.active').find('a').data("roomCategory");

    if (roomCategory != undefined)
    {
        $("#form-find-reserve").trigger("submit");
    }

}

function clearReserveRoom() {
    // $("#id_frm_crt")[0].reset();
    $(':input','#id_frm_crt')
        // .not(':button, :submit, :reset, :hidden')
        .not(':button, :submit, :reset')
        .val('')
        .prop('checked', false)
        .prop('selected', false);

    $("#id_frm_crt_room_name").empty();
}

function tabsChangeTo(status) {
    if (status == "disabled") {
        $(".nav-tabs").find("li").addClass("disabled");
        $(".nav-tabs").find("a[data-toggle=tab]").removeAttr("data-toggle");
    } else {
        $(".nav-tabs").find("li").removeClass("disabled");
        $(".nav-tabs").find("a").attr("data-toggle","tab");
    }
}

function tabToIndex(n) {
    $(`ul.nav-tabs`).find(`li:nth-child(${n})`).find(`a`).trigger(`click`);
}

function runTooltip() {
    $('[data-toggle="popover"]').popover({
        container: 'body'
    }).on('shown.bs.popover', function() {
        $('[data-toggle="tooltip"]').tooltip({
            container: 'body'
        });
    })


    $('[data-toggle="tooltip"]').tooltip({
        container: 'body'
    });
}

function onSubmitReserveRoom(_this)
{
    if (isSubmittingReserve) {
        return;
    }

    $("#id_frm_crt").trigger("submit");
}

function genDepartmentFromPic(itemID) {
    let selectedData = employeeCollection.find(item => item.id == itemID);

    // remove element meeting category kalau dia employee dan tidak ada head_employeenya
    if (selectedData.head_employee_id == null || selectedData.head_employee_id == "") {
        $('#element_meeting_category').hide();
    } else {
        $('#element_meeting_category').show();
    }

    if (selectedData) {
        $("#id_frm_crt_alocation_name").val(selectedData.department_name);
        $("#id_frm_crt_alocation_id").val(selectedData.department_id);
    }
}

function genPantryDetail() {
    $("#tbl_meeting_category").find("tbody").empty();
    if (pantryPackageDetailCollection != null)  {
        let itemHtml;

        $.each(pantryPackageDetailCollection, function (key, item) { 
            itemHtml = `
                <tr id="pkg-detail-row-${item.id}">
                    <td style="word-wrap: break-word">${key+1}</td>
                    <td style="word-wrap: break-word">${item.name}</td>
                    <td style="word-wrap: break-word">${item.description || ""}</td>
                    <td style="word-wrap: break-word">
                        <div class="form-line">
                            <input autocomplete="off" type="text" class="form-control number-without-arrow inp_note_package_detail" value="${item.note}">
                        </div>
                    </td>
                    <td>
                        <div class="form-line">
                            <input autocomplete="off" type="number" class="form-control text-center number-without-arrow inp_qty_package_detail" value="${item.qty}">
                        </div>
                    </td>
                </tr>
            `;
    
            $("#tbl_meeting_category").find("tbody").append(itemHtml);
            $(`#pkg-detail-row-${item.id}`).data("pkgDetailId", item.id);
        });
    }
}

function reGenQtyPatryDetail() {
    let ttlParticipant = gPartisipantManual.length + gEmployeesSelectedArray.length;

    $.each(pantryPackageDetailCollection, function (key, item) { 
        pantryPackageDetailCollection[key]["qty"] = ttlParticipant;
    });

    genPantryDetail();
}

// external attendess function
function clickPartisipantManualOpen(tp = "", dd = 0) {
    if (tp == "update") {
        var name = gPartisipantManual[dd]['name'];
        var email = gPartisipantManual[dd]['email'];
        var company = gPartisipantManual[dd]['company'];
        var position = gPartisipantManual[dd]['position'];
    } else {
        var name = "";
        var email = "";
        var company = "";
        var position = "";
    }
    var html = '<form id="id_frm_crt_manual" >\
                        <label for="id_frm_crt_manual_name">NAME</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off" value="' + name + '" required type="text" id="id_frm_crt_manual_name" class="form-control" placeholder="Enter the name">\
                            </div>\
                        </div>\
                        <label for="id_frm_crt_manual_email">EMAIL</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off"  value="' + email + '" type="email" id="id_frm_crt_manual_email" class="form-control" placeholder="Enter the email address">\
                            </div>\
                        </div>\
                        <label for="id_frm_crt_manual_org">COMPANY/ORGANIZATION</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off" value="' + company + '"  required type="text" id="id_frm_crt_manual_company" class="form-control" placeholder="Enter the company/organization">\
                            </div>\
                        </div>\
                        <label for="id_frm_crt_manual_position">POSITION</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off" value="' + position + '"  type="text" id="id_frm_crt_manual_position" class="form-control" placeholder="Enter the position">\
                            </div>\
                        </div>\
                        <br>\
                        <button style="display:none;" id="id_btn_crt_manual" class="btn btn-primary m-t-15 waves-effect">LOGIN</button>\
                    </form>';
    Swal.fire({
        title: 'Add external attendees',
        html: html,
        focusConfirm: false,
        showConfirmButton: true,
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        reverseButtons: true,
        confirmButtonText: tp == "update" ? "Update !" : 'Add !',
        confirmButtonAriaLabel: 'manually!',
        preConfirm: function(r) {
            if ($('#id_frm_crt_manual').valid()) {
                return true;
            } else {
                return false;
            }
            // console.log($('#id_frm_crt_manual').valid())  
        }
    }).then((result) => {
        if (result.value) {
            var data = {
                name: $('#id_frm_crt_manual_name').val(),
                email: $('#id_frm_crt_manual_email').val(),
                company: $('#id_frm_crt_manual_company').val(),
                position: $('#id_frm_crt_manual_position').val(),
            }
            if (tp == "update") {
                gPartisipantManual[dd] = data;
            } else {

                gPartisipantManual.push(data);
            }
            reloadPartisipantManual();

        }
        return false;
    });
}

function reloadPartisipantManual(withDelete = true) {
    var htmlEmp = '';
    $.each(gPartisipantManual, (index, item) => {
        var s = "update";
        htmlEmp += '<tr  id="id_tr_idmanual_' + index + '" onclick="clickPartisipantManualOpen(&quot;' + s + '&quot;,' + index + ')" style="cursor:pointer;">';
        htmlEmp += `<td style="width: 90%; padding: 2px 5px">
        <b>${item.name}</b>
        <br>
        <small>
            ${item.email}
        </small>
        </td>`;
        if (withDelete == true)
        {
            htmlEmp += '<td>\
                <button data-item="' + index + '" onclick="removeCrtParticipantManual($(this))" type="button" class="btn bg-red btn-sm waves-effect">\
                    <i class="material-icons" >delete</i> \
                </button>\
            </td>';
        }
        htmlEmp += '</tr>';
    });
    $('#id_list_tbl_participant_manual tbody').html(htmlEmp);
    reGenQtyPatryDetail();
}

function removeCrtParticipantManual(t) {
    var item = t.data('item');
    var idtr = '#id_tr_idmanual_' + item;
    var removeN = item;
    gPartisipantManual.splice(removeN, 1);
    $(idtr).remove().delay(200);
    reloadPartisipantManual();
}

function clickPartisipantAdd(t) {
    const vals = $('#id_frm_crt_participant').val() || [];
    // merge ke gEmployeesSelected lalu sync (avoid duplicates)
    vals.forEach(v => {
        const val = v.toString();
        if (!gEmployeesSelected.includes(val)) gEmployeesSelected.push(val);
    });

    // rebuild array objects sama seperti di handler change
    gEmployeesSelectedArray = [];
    gEmployeesSelected.forEach(val => {
        let emp = employeeCollection.find(x => (x.id == val || x.nik == val));
        if (!emp) {
            const opt = $(`#id_frm_crt_participant option[value='${val}']`);
            const raw = opt.attr('data-obj');
            if (raw) {
                try { emp = JSON.parse(decodeURIComponent(raw)); } catch(e){ emp = null; }
            }
        }
        if (emp) gEmployeesSelectedArray.push(emp);
    });

    reloadPartisipant();
    reloadPartisipantSelected();
}

function reloadPartisipant() {
    // var htmlEmp = '<option value=""></option>';
    var htmlEmp = '';
    $.each(employeeCollection, (index, item) => {
        if (gEmployeesSelected.indexOf(item.nik) < 0) {
            if (gEmployeePIC != item.nik) {
                htmlEmp += '<option value="' + item.nik + '">' + item.name + ' - ' + item.department_name + '</option>';
            }
        }
    });
    reGenQtyPatryDetail();
    select_enable();
}

function reloadPartisipantSelected(withDelete = true) {
    let htmlEmp = "";

    // 1) Buang semua undefined/null
    gEmployeesSelectedArray = (gEmployeesSelectedArray || []).filter(x => x && x.id);

    // 2) Jika array kosong → clear dan selesai
    if (!gEmployeesSelectedArray.length || !gEmployeesSelected.length) {
        $("#id_list_tbl_participant tbody").html("");
        return;
    }

    // --- Pastikan host paling atas ---
    if (lastSelectedHost) {
        // Move host to front on ID array
        gEmployeesSelected = [
            lastSelectedHost,
            ...gEmployeesSelected.filter(x => x !== lastSelectedHost)
        ];

        // Move host to front on object array
        gEmployeesSelectedArray = [
            gEmployeesSelectedArray.find(
                x => x.id == lastSelectedHost || x.nik == lastSelectedHost
            ),
            ...gEmployeesSelectedArray.filter(
                x => !(x.id == lastSelectedHost || x.nik == lastSelectedHost)
            )
        ];
    }

    // --- Render rows ---
    gEmployeesSelected.forEach(val => {
        const emp = gEmployeesSelectedArray.find(
            x => x.id == val || x.nik == val
        );
        if (!emp) return;

        htmlEmp += `
            <tr id="id_tr_id_${val}" data-id="${val}">
                <td style="width:90%; vertical-align:middle;">
                    <div style="font-size:14px; font-weight:600; margin-bottom:1px;">
                        ${escapeHtml(emp.name)}
                    </div>
                    <div style="font-size:11px; color:#666; margin-bottom:1px;">
                        ${escapeHtml(emp.department_name || "")}
                    </div>
                </td>
        `;

        if (val === lastSelectedHost) {
            htmlEmp += `
                <td style="vertical-align: middle;">
                    <button class="btn btn-default btn-sm" disabled data-toggle="tooltip" title="Host">
                        <i class="material-icons">person</i>
                    </button>
                </td>
            `;
        } else if (withDelete === true) {
            // gunakan class untuk delegasi, simpan data-item sebagai string
            htmlEmp += `
                <td style="vertical-align: middle;">
                    <button class="btn bg-red btn-sm waves-effect btn-remove-participant"
                            data-item="${val}">
                        <i class="material-icons">delete</i>
                    </button>
                </td>
            `;
        }

        htmlEmp += `</tr>`;
    });

    $("#id_list_tbl_participant tbody").html(htmlEmp);
    reGenQtyPatryDetail();
}

$(document).on('click', '.btn-remove-participant', function (ev) {
    ev.preventDefault();
    removeCrtParticipant($(this));
});

function removeCrtParticipant($btn) {
    // baca data-item sebagai string
    const itemRaw = $btn.attr('data-item') || $btn.data('item');
    if (!itemRaw) return;
    const item = String(itemRaw);

    // jangan hapus host
    if (lastSelectedHost && item === String(lastSelectedHost)) return;

    // 1) remove from ID array (string-matching)
    gEmployeesSelected = gEmployeesSelected.filter(v => String(v) !== item);

    // 2) remove from object array
    gEmployeesSelectedArray = gEmployeesSelectedArray.filter(emp => {
        return !(String(emp.id) === item || String(emp.nik) === item);
    });

    // 3) unselect di bootstrap-select secara aman
    let curVals = $('#id_frm_crt_participant').val() || [];
    // curVals items bisa number atau string, jadi cast semua ke string
    curVals = curVals.map(v => String(v));
    const newVals = curVals.filter(v => v !== item);

    // apply new selection
    $('#id_frm_crt_participant').selectpicker('val', newVals);
    $('#id_frm_crt_participant').selectpicker('refresh');

    // 4) refresh UI
    reloadPartisipant(); // update available options jika perlu
    reloadPartisipantSelected();
}

function tooltipStatus(status = "") {
    switch (status) {
        case "Pending":
            return "The meeting is awaiting approval from the admin/helpdesk/service officer.";
        case "Meeting Expired":
            return "The meeting has passed its scheduled time or has already concluded.";
        case "Meeting Rejected":
            return "The meeting request was rejected by the admin/helpdesk/service officer at the time of booking.";
        case "Meeting Queue":
            return "The meeting is in the queue and has not yet started.";
        case "Meeting Ongoing":
            return "The meeting is currently in progress.";
        case "Meeting In Progress":
            return "The meeting is actively taking place at this moment.";
        case "Meeting Canceled":
            return "The meeting has been canceled by oganizer or admin.";
        default:
            return "";
    }
}

// table booking list
function init_table_booking_list() {
    tbldata = $("#tbldata").DataTable({
        searching: false,
        bLengthChange: false,
        bInfo: true,
        ordering: true,
        columns: [
            {data:"no", name:"no", searchable:false},
            {
                data: "status",
                name: "status",
                searchable: false,
                render: function(_, _, item) {
                const now = moment();
                const momentStart = moment(item.server_start);
                const momentEnd = moment(item.server_end);
                const diffMomentEnd = momentEnd.clone().add(item.extended_duration - 0, "minutes");

                let status = "";
                let color = "";

                // ---------------------------------------------------
                // 1. APPROVED FLOW
                // ---------------------------------------------------
                if (item.is_approve == 1) {

                    const nowUnix = now.unix();
                    const startUnix = momentStart.unix();
                    const endUnix = momentEnd.unix();

                    if (nowUnix > endUnix || now.diff(diffMomentEnd) >= 0) {
                        status = `Meeting Expired`;
                        color = "light-green";

                    } else if (nowUnix >= startUnix && nowUnix <= endUnix) {
                        status = `Meeting In Progress`;
                        color = "green";
                    } else if (momentStart.diff(now, "minutes") <= 0) {
                        status = `Meeting Ongoing`;
                        color = "blue";

                    } else if (nowUnix <= moment(item.start).unix()) {
                        status = "Meeting Queue";
                        color = "blue";
                    }
                }

                // ---------------------------------------------------
                // 2. NOT APPROVED FLOW
                // ---------------------------------------------------
                else {
                    if (now.unix() > momentEnd.unix() || now.diff(diffMomentEnd) >= 0) {
                        status = "Meeting Expired";
                        color = "light-green";
                    } else {
                        status = "Pending";
                        color = "blue";
                    }
                }

                // ---------------------------------------------------
                // 3. OVERRIDE RULES (selalu menang)
                // ---------------------------------------------------

                if ((item.is_alive - 0) === 0) {
                    status = "Pending";
                    color = "blue";
                }

                if (item.is_canceled == 1) {
                    status = "Meeting Canceled";
                    color = "red";
                }

                if (item.is_approve == 2) {
                    status = "Meeting Rejected";
                    color = "red";
                }

                if (item.is_expired == 1 || item.end_early_meeting == 1) {
                    status = "Meeting Expired";
                    color = "light-green";
                }

                return `<span style='color: ${color};'  
                        data-toggle="tooltip" 
                        data-placement="right" 
                        title="${tooltipStatus(status)}" 
                        data-html="true">
                        ${status}
                    </span>`;
            }},
            {
                data:"title", 
                name:"title", 
                searchable:false, 
                orderable:true,
                render: function(_, _, item) {
                    return `<a 
                        href="javascript:void(0)"
                        onclick="openPopupDetail($(this), ${item.booking_id})"
                        data-toggle="tooltip" 
                        data-placement="top" 
                        title="Click To View Detail" 
                        data-html="true"
                        style="cursor:pointer; text-decoration: none; font-weight: bold; color: #686868" >
                        ${item.title}
                    </a>`;
                }
            },
            {
                data:"room_name", name:"room_name", searchable:false, orderable:true},
            {
                data:"booking_date", name:"booking_date", searchable:false, orderable:true},
            {
                data:"time", name:"time", searchable:false, orderable:false,
                render: function(_, _, item) {
                    return item.time;
                }
            },
            {
                width: "10px",
                data:"attendees", name:"attendees", searchable:false, orderable:false, render: function(_, _, item) {
                return `
                    <a 
                        data-toggle="tooltip" 
                        data-placement="top" 
                        title="List Attendees" 
                        data-html="true"
                        onclick="openPartispant($(this))" 
                        data-booking_id="${item.booking_id}" 
                        data-title="${item.title}" 
                        style="cursor:pointer;font-size:16px;font-weight:bold;" >
                        ${item.attendees} ${item.attendees > 1 ? "participants" : "participant"}
                    </a>
                `;
                // return `${item.attendees} participants`;
            }},
            {data:"pic", name:"pic", searchable:false, orderable:false, render: function(_, _, item) {
                return `
                    <a 
                        data-toggle="tooltip" 
                        data-placement="top" 
                        title="Detail Organizer" 
                        data-html="true"
                        onclick="clickPIC($(this))" 
                        data-id="${item.booking_id}" 
                        style="cursor:pointer;font-size:16px;font-weight:bold;" >
                        ${item.pic}
                    </a>
                `;
            }},
            {
                className: "center",
                data:"action", name:"action", searchable:false, orderable:false, render: function(_, _, item) {
                let bookingTz = item.timezone == "SE Asia Standard Time" ? "Asia/Jakarta" : item.timezone;
                let momentEnd = moment(item.server_end);
                let momentStart = moment(item.server_start);
                let extendTime = item.extended_duration -0;
                let diffMomentEnd = momentEnd.add(extendTime, 'minutes');
                let html = ``;
                let bookExpr = false;
                
                if ( moment().diff(diffMomentEnd) >= 0 || item.is_expired == 1 ) {
                    bookExpr = true;
                }

                let bookRun = false;

                if (item.end_early_meeting == 1 || (
                    moment().unix() <= momentEnd.unix() &&
                    moment().unix() >= momentStart.unix()
                )) {
                    bookRun = true;
                }

                let authUserAttends = item.attendees_list.internal_attendess.filter(item => item.nik == app.auth.nik);
                let authUserAttend = authUserAttends.length > 0 ? authUserAttends[0] : null;
                
                if(
                    bookExpr == false 
                    && item.is_canceled == 0
                ) {
                    if (bookRun) {
                        if (item.end_early_meeting == 0 && item.is_approve == 1) {
                            if (
                                app.auth.level != "2" 
                                || app.auth.nik == item.created_by
                                || ( app.auth.level == "2" &&  app.auth.nik == item.pic_nik )
                            ) {
                                html += `<a
                                    onclick="extendMeeting($(this))"
                                    data-id="${item.id}"
                                    data-booking_id="${item.booking_id}"
                                    data-name="${item.title}"
                                    data-toggle="tooltip"
                                    data-placement="left"
                                    title="Extend Meeting"
                                    data-html="true"
                                    style="cursor:pointer;"
                                >
                                    <i class="material-icons col-cyan">access_time</i>
                                </a>`;

                                html += `<a
                                    onclick="endMeeting($(this))"
                                    data-id="${item.id}"
                                    data-booking_id="${item.booking_id}"
                                    data-name="${item.title}"
                                    data-toggle="tooltip"
                                    data-placement="left"
                                    title="End Meeting"
                                    data-html="true"
                                    style="cursor:pointer;"
                                >
                                    <i class="material-icons col-red">cancel</i>
                                </a>`;
                            }

                            if (authUserAttends.length > 0 && (authUserAttend != null && authUserAttend.attendance_status == "0")) {
                                html += `<a
                                    onclick="openAttendStatus($(this))"
                                    data-id="${item.id}"
                                    data-booking_id="${item.booking_id}"
                                    data-name="${item.title}"
                                    data-toggle="tooltip"
                                    data-placement="left"
                                    title="Attend / Decline"
                                    data-html="true"
                                    style="cursor:pointer;"
                                >
                                    <i class="material-icons col-green">check_circle</i>
                                </a>`;
                            }
                        }
                    } else if (
                        app.auth.level != "2" 
                        || app.auth.nik == item.created_by
                        || ( app.auth.level == "2" &&  app.auth.nik == item.pic_nik )
                    ) {
                            if (item.is_approve == 1) {
                                html += `
                                <a   
                                data-toggle="tooltip" 
                                data-placement="top" 
                                title="Add Attendees" 
                                data-html="true"
                                onclick="addInvitation($(this))" >
                                    <i 
                                    class="material-icons col-cyan" 
                                    style="vertical-align: middle; cursor:pointer;" 
                                    data-original-title="" 
                                    title="">group</i>
                                </a>
                                `;

                                // kalau bukan room approval
                                if (item.is_enable_approval != 1) {
                                    html += `
                                    <a  
                        
                                    data-id="${item.id}" 
                                    data-booking_id="${item.booking_id}" 
                                    data-name="${item.title}" 
                                    data-date="${item.date}" 
                                    data-start="${item.start}" 
                                    data-end="${item.end}" 
                                    data-room_name="${item.room_name}" 
                                    data-room_id="${item.room_id}" 
                                    data-toggle="tooltip" 
                                    data-placement="top" 
                                    title="Edit/Reschedule" 
                                    data-html="true"
                                    onclick="rescheduleMeeting($(this))" ><i 
                                        class="material-icons col-cyan" 
                                        style="vertical-align: middle; cursor:pointer;" 
                                        data-original-title="" 
                                        title="">edit</i></a>
                                    `;
                                }
                            } else if (item.is_enable_approval == 1 || (item.is_enable_approval == 1 && (item.is_alive - 0) === 0)) {
                                html += `
                                <a  
                    
                                data-id="${item.id}" 
                                data-booking_id="${item.booking_id}" 
                                data-name="${item.title}" 
                                data-date="${item.date}" 
                                data-start="${item.start}" 
                                data-end="${item.end}" 
                                data-room_name="${item.room_name}" 
                                data-room_id="${item.room_id}" 
                                data-toggle="tooltip" 
                                data-placement="top" 
                                title="Edit/Reschedule" 
                                data-html="true"
                                onclick="rescheduleMeeting($(this))" ><i 
                                    class="material-icons col-cyan" 
                                    style="vertical-align: middle; cursor:pointer;" 
                                    data-original-title="" 
                                    title="">edit</i></a>
                                `;
                            }

                            let isShowCancel = true;
                            // untuk training room hanya bisa cancel 14 hari sebelum meeting
                            if (item.booking_type == "trainingroom" && !isHPlus(item.date, 14)) {
                                isShowCancel = false;
                            }
                            if (isShowCancel == true) {
                                let cancelMeetingFunc = item.booking_type != "trainingroom" 
                                ? "cancelMeeting($(this))"
                                : "cancelMeetingTraining($(this))";
                                html += `
                                <a  
                                data-id="${item.id}" 
                                data-booking_id="${item.booking_id}" 
                                data-name="${item.title}" 
                                data-toggle="tooltip" 
                                data-placement="top" 
                                title="Cancel" 
                                data-html="true"
                                onclick="${cancelMeetingFunc}" ><i 
                                    class="material-icons col-red" 
                                    style="vertical-align: middle ;cursor:pointer;" 
                                    data-original-title="" 
                                    title="">close</i></a>
                                `;
                            }
                    }
                }
                return html;
            }},
        ],
        "order": [[ 0, 'desc' ]],
        "searching": true,
        "pageLength": 20,
        ajax: {
            url: bs + ajax.url.get_bookings,
            contentType: 'application/json',
            beforeSend: function() {
                if (typeof tbldata != "undefined" && tbldata.hasOwnProperty('settings') && tbldata.settings()[0].jqXHR != null) {
                    tbldata.settings()[0].jqXHR.abort();
                }
            },
            data: function (param) {
                let orders = param.order;
                let columns = param.columns;
                delete param.order;
                delete param.columns;
                param.booking_date = $("#id_schedule_daterange_search").val();
                param.booking_organizer = $("#id_schedule_employee_search").val();
                param.booking_building = $("#id_schedule_building_search").val();
                param.booking_room = $("#id_schedule_room_search").val();
                

                param.sort_column = columns[orders[0]["column"]]["name"];
                param.sort_dir = orders[0]["dir"];
            },
            dataSrc: function (json) {  
                json.draw =  json.collection.draw;
                json.recordsFiltered =  json.collection.recordsFiltered;
                json.recordsTotal =  json.collection.recordsTotal;

                // bookings key by booking_id
                bookings = json.collection.data.reduce((acc, item) => {
                    acc[item.booking_id] = item;
                    return acc;
                }, {});
                
                return json.collection.data;
            } 
        },
        processing: true,
        serverSide: true,
        drawCallback: function (settings) {
            $('[data-toggle="tooltip"]').tooltip();
        },
        initComplete: function() {
        // ubah placeholder search bawaan
            var $searchInput = $('#tbldata_filter input'); // DataTable men-generate input dengan id _filter
            $searchInput.attr('placeholder', 'Search Subject'); 
            $searchInput.addClass('form-control'); // optional: biar tampilannya bootstrap
        },
        createdRow: function( row, data, dataIndex ) {
            $(row).attr('id', `booking-row-${data.booking_id}`);
            $(row).data("bookingData", data);
            $(row).find('td:eq(8)')
                .addClass("dtfc-fixed-right")
                .css({"position": "sticky", "right": "0px"});
        },
    });
}

function reloadTable() {
    if (typeof tbldata != "undefined") {
        tbldata.ajax.reload();
    }
};

function detailData(_this)
{
    // init_time_reserve_form();
    init_pic_reserve_form();
    init_alocation_reserve_form();

    let row = _this.parents("tr");
    let item = row.data("bookingData");
    // console.log(item);

    $("#id_frm_crt_room_name").text(item.room_name);
    $("#id_frm_crt_booking_type").val(item.booking_type);
    $("#id_frm_crt_date").val(item.date);
    $("#id_frm_crt_room_id").val(item.room_id);


    $("#id_frm_crt_title").val(item.title);
    
    let start = moment(item.start).format("HH:mm");
    generateOptTime("#id_frm_crt_timestart", [start], [], start);
    let end = moment(item.end).format("HH:mm");
    generateOptTime("#id_frm_crt_timeend", [end], [], end);

    $(`#id_frm_crt_pic option:contains('${item.pic}')`).prop("selected", true).trigger("change");

    $("#id_frm_crt_alocation_name").val(item.alocation_name);
    $("#id_frm_crt_note").val(item.note);
    $("#id_frm_crt_external_link").val(item.external_link);
    if (item.is_private == 1) {
        $("#id_frm_crt_is_private").prop("checked", true);
    }

    if  (item.attendees_list.internal_attendess.length > 0)
    {
        gEmployeesSelectedArray = item.attendees_list.internal_attendess;
        gEmployeesSelected = gEmployeesSelectedArray.map(item => item.nik);
        reloadPartisipantSelected(false);
    }

    if  (item.attendees_list.external_attendess.length > 0)
    {
        gPartisipantManual = item.attendees_list.external_attendess;
        reloadPartisipantManual(false);
    }

    if (item.package_menus.length > 0)
    {
        $("#id_frm_crt_meeting_category").val(item.package_id).trigger("change");
        
        pantryPackageDetailCollection = item.package_menus;
        genPantryDetail();
    }
    
    tabsChangeTo("disabled");
    disableAllForm();
    $("#id_btn_crt_submit_booking").addClass("hidden");
    $(".add-attendance-section").addClass("hidden");
    $("#id_area_find_room").addClass("hidden");
    $("#id_area_booklist").addClass("hidden");
    $("#id_area_reserve_room").removeClass("hidden");
    
}

function disableAllForm()
{
    $(':input','#id_frm_crt').prop("disabled", true);
}

function enabledAllForm()
{
    $(':input','#id_frm_crt').prop("disabled", false);
}

function changeTimeIntoTimezone(time, $timezone) {
    var dataMoment = moment.tz(time, $timezone);
    var localtimezone = moment.tz.guess(true);
    if ($timezone != localtimezone) {
        return dataMoment.clone().tz(localtimezone);
    }else{
        return dataMoment;
    }
}

function rescheduleClockMinutes(value) {
    var match = String(value || '').match(/(?:^|\s)(\d{1,2}):(\d{2})/);
    if (!match) return null;
    return (parseInt(match[1], 10) * 60) + parseInt(match[2], 10);
}

function rescheduleFormatMinutes(value) {
    var minutes = Math.max(0, Math.min(1440, Math.round(Number(value) || 0)));
    var hour = Math.floor(minutes / 60);
    var minute = minutes % 60;
    return String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0');
}

function rescheduleFormatDuration(value) {
    var minutes = Math.max(0, Math.round(Number(value) || 0));
    var hours = Math.floor(minutes / 60);
    var remainder = minutes % 60;
    if (!hours) return minutes + (minutes === 1 ? ' min' : ' mins');
    return hours + (hours === 1 ? ' hour' : ' hours') + (remainder ? ' ' + remainder + (remainder === 1 ? ' min' : ' mins') : '');
}

function rescheduleWorkDays(value) {
    var days = Array.isArray(value) ? value : String(value || '').split(',');
    return days.map(function(day) { return String(day || '').trim().toUpperCase(); }).filter(Boolean);
}

function isRescheduleWorkingDay(date, policy) {
    var days = (policy && policy.workDays) || [];
    if (!days.length) return true;
    var selected = moment(date);
    var shortName = selected.format('ddd').toUpperCase();
    var longName = selected.format('dddd').toUpperCase();
    return days.some(function(day) {
        return day === shortName || day === longName || longName.indexOf(day) === 0 || day.indexOf(shortName) === 0;
    });
}

function reschedulePolicyFromRoom(room) {
    room = room || {};
    var workTime = String(room.work_time || '').split('-');
    var workStart = rescheduleClockMinutes(room.work_start || workTime[0]);
    var workEnd = rescheduleClockMinutes(room.work_end || workTime[1]);
    workStart = Math.ceil((workStart === null ? 360 : workStart) / 15) * 15;
    workEnd = Math.floor((workEnd === null ? 1439 : workEnd) / 15) * 15;
    return {
        workStart: workStart,
        workEnd: workEnd,
        workDays: rescheduleWorkDays(room.work_day),
        timeData: Array.isArray(room.datatime) ? room.datatime : []
    };
}

function rescheduleBusyIntervals(policy) {
    var points = (policy.timeData || []).map(function(item) {
        return { minute: rescheduleClockMinutes(item.time_array), booked: Number(item.book) > 0 };
    }).filter(function(item) { return item.minute !== null; }).sort(function(a, b) { return a.minute - b.minute; });
    var intervals = [];
    points.forEach(function(point, index) {
        if (!point.booked) return;
        var nextMinute = points[index + 1] ? points[index + 1].minute : point.minute + 15;
        intervals.push({ start: point.minute, end: Math.max(point.minute + 15, nextMinute) });
    });
    return intervals;
}

function rescheduleRangeError(startMinute, endMinute) {
    var date = $('#id_frm_res_date').val();
    var policy = gRescheduleTimePolicy;
    if (!policy || !date) return 'Room availability has not been loaded.';
    if (!isRescheduleWorkingDay(date, policy)) return 'Room unavailable on this day.';
    if (startMinute < policy.workStart || endMinute > policy.workEnd) return 'Time must stay within room working hours.';
    if (endMinute - startMinute < 15) return 'Minimum duration is 15 minutes.';
    if (moment(date).isSame(moment(), 'day')) {
        var nextQuarter = Math.ceil((moment().hours() * 60 + moment().minutes()) / 15) * 15;
        if (startMinute < nextQuarter) return 'The selected time has already passed.';
    }
    var conflict = rescheduleBusyIntervals(policy).some(function(interval) {
        return startMinute < interval.end && endMinute > interval.start;
    });
    return conflict ? 'The selected range overlaps another meeting.' : '';
}

function renderRescheduleBusySegments(policy) {
    var duration = policy.workEnd - policy.workStart;
    var html = duration > 0 ? rescheduleBusyIntervals(policy).map(function(interval) {
        var start = Math.max(policy.workStart, interval.start);
        var end = Math.min(policy.workEnd, interval.end);
        if (end <= start) return '';
        var left = ((start - policy.workStart) / duration) * 100;
        var width = ((end - start) / duration) * 100;
        return '<span class="reschedule-busy-segment" style="left:' + left + '%;width:' + width + '%"></span>';
    }).join('') : '';
    $('#id_res_time_busy').html(html);
}

function findRescheduleRange(policy, preferredDuration) {
    var duration = Math.max(15, Math.ceil((preferredDuration || 30) / 15) * 15);
    var first = policy.workStart;
    var date = $('#id_frm_res_date').val();
    if (moment(date).isSame(moment(), 'day')) {
        first = Math.max(first, Math.ceil((moment().hours() * 60 + moment().minutes()) / 15) * 15);
    }
    for (var start = first; start + duration <= policy.workEnd; start += 15) {
        if (!rescheduleRangeError(start, start + duration)) return [start, start + duration];
    }
    for (var fallback = first; fallback + 15 <= policy.workEnd; fallback += 15) {
        if (!rescheduleRangeError(fallback, fallback + 15)) return [fallback, fallback + 15];
    }
    return null;
}

function resetRescheduleTimeline(message) {
    var target = document.getElementById('id_res_time_slider');
    if (target && target.noUiSlider) target.noUiSlider.destroy();
    gRescheduleTimeSlider = null;
    gRescheduleDragSelection = null;
    gRescheduleHasDraft = false;
    $('#id_res_time_busy').empty();
    $('#id_res_time_slots').html('<div class="reschedule-time-slots-empty">Loading room availability...</div>');
    $('#id_frm_res_start,#id_frm_res_finish').text('--:--');
    $('#id_res_time_duration').text('0 hours');
    $('#id_res_time_message').text(message || 'Loading room availability...').removeClass('is-error');
    $('.reschedule-time-range').removeClass('is-invalid');
    $('#id_btn_reschedule_action').prop('disabled', true);
}

function renderRescheduleTimeline(policy, preserveCurrentRange) {
    var target = document.getElementById('id_res_time_slots');
    gRescheduleTimePolicy = policy;
    resetRescheduleTimeline('Click and drag on the calendar to draw a new time range. Red blocks are already booked.');
    $('#id_res_work_start').text(rescheduleFormatMinutes(policy.workStart));
    $('#id_res_work_end').text(rescheduleFormatMinutes(policy.workEnd));

    var date = $('#id_frm_res_date').val();
    if (!isRescheduleWorkingDay(date, policy)) {
        $('#id_res_time_message').text('Room unavailable on this day.').addClass('is-error');
        $('#id_frm_res_start_input,#id_frm_res_end_input').val('');
        return;
    }
    if (!target || policy.workEnd - policy.workStart < 15) {
        $('#id_res_time_message').text('Room working hours are not available.').addClass('is-error');
        return;
    }

    var selected = null;
    var isCurrentSelection = false;
    if (preserveCurrentRange) {
        var currentStart = rescheduleClockMinutes($('#id_frm_res_start_input').val());
        var currentEnd = rescheduleClockMinutes($('#id_frm_res_end_input').val());
        if (currentStart !== null && currentEnd !== null) {
            currentStart = Math.round(currentStart / 15) * 15;
            currentEnd = Math.round(currentEnd / 15) * 15;
            if (!rescheduleRangeError(currentStart, currentEnd)) {
                selected = [currentStart, currentEnd];
                isCurrentSelection = true;
            }
        }
    }
    var firstAvailable = findRescheduleRange(policy, gRescheduleOriginalDuration);
    if (!selected && !firstAvailable) {
        $('#id_res_time_message').text('No available time range for this date.').addClass('is-error');
        $('#id_frm_res_start_input,#id_frm_res_end_input').val('');
    }

    renderRescheduleSlotGrid(policy, selected, date, isCurrentSelection);
}

function renderRescheduleSlotGrid(policy, selected, date, isCurrentSelection) {
    var totalMinutes = policy.workEnd - policy.workStart;
    if (totalMinutes <= 0) {
        $('#id_res_time_slots').html('<div class="reschedule-time-slots-empty">Room working hours are unavailable.</div>');
        return;
    }

    var trackHeight = Math.max(360, Math.ceil(totalMinutes / 30) * 36);
    var axisHtml = '';
    var linesHtml = '';
    for (var minute = policy.workStart; minute <= policy.workEnd; minute += 30) {
        var lineTop = ((minute - policy.workStart) / totalMinutes) * 100;
        axisHtml += '<span style="top:' + lineTop + '%">' + rescheduleFormatMinutes(minute) + '</span>';
        linesHtml += '<i class="reschedule-day-line' + (minute % 60 === 0 ? ' is-hour' : '') + '" style="top:' + lineTop + '%"></i>';
    }

    var mergedBusy = [];
    rescheduleBusyIntervals(policy).forEach(function(interval) {
        var clipped = { start: Math.max(policy.workStart, interval.start), end: Math.min(policy.workEnd, interval.end) };
        if (clipped.end <= clipped.start) return;
        var previous = mergedBusy[mergedBusy.length - 1];
        if (previous && clipped.start <= previous.end) previous.end = Math.max(previous.end, clipped.end);
        else mergedBusy.push(clipped);
    });
    var bookedHtml = mergedBusy.map(function(interval) {
        var top = ((interval.start - policy.workStart) / totalMinutes) * 100;
        var height = ((interval.end - interval.start) / totalMinutes) * 100;
        return '<div class="reschedule-booked-block" style="top:' + top + '%;height:' + height + '%"><strong>Booked</strong><span>' + rescheduleFormatMinutes(interval.start) + ' &ndash; ' + rescheduleFormatMinutes(interval.end) + '</span></div>';
    }).join('');

    var pastHtml = '';
    if (moment(date).isSame(moment(), 'day')) {
        var nowMinute = Math.min(policy.workEnd, Math.max(policy.workStart, moment().hours() * 60 + moment().minutes()));
        if (nowMinute > policy.workStart) pastHtml = '<div class="reschedule-past-block" style="top:0;height:' + (((nowMinute - policy.workStart) / totalMinutes) * 100) + '%"></div>';
    }

    var html = '<div class="reschedule-day-calendar" style="--reschedule-track-height:' + trackHeight + 'px">' +
        '<div class="reschedule-day-axis">' + axisHtml + '</div>' +
        '<div class="reschedule-day-track" data-work-start="' + policy.workStart + '" data-work-end="' + policy.workEnd + '" aria-label="Click and drag to draw a new meeting time">' +
        linesHtml + pastHtml + bookedHtml + '<div class="reschedule-selected-block" style="display:none"><strong>New schedule</strong><span></span></div></div></div>';
    $('#id_res_time_slots').html(html);

    if (selected) {
        applyRescheduleSlotSelection(selected[0], selected[1], isCurrentSelection);
        var selectedTop = ((selected[0] - policy.workStart) / totalMinutes) * trackHeight;
        $('#id_res_time_slots').scrollTop(Math.max(0, selectedTop - 125));
    } else {
        $('#id_btn_reschedule_action').prop('disabled', true);
    }
}

function applyRescheduleSlotSelection(startMinute, endMinute, isCurrentSelection) {
    var date = $('#id_frm_res_date').val();
    var error = rescheduleRangeError(startMinute, endMinute);
    var startText = rescheduleFormatMinutes(startMinute);
    var endText = rescheduleFormatMinutes(endMinute);
    var policy = gRescheduleTimePolicy;
    var totalMinutes = policy ? policy.workEnd - policy.workStart : 0;
    if (policy && totalMinutes > 0) {
        var top = ((startMinute - policy.workStart) / totalMinutes) * 100;
        var height = ((endMinute - startMinute) / totalMinutes) * 100;
        $('.reschedule-selected-block').css({ display: 'block', top: top + '%', height: height + '%' }).toggleClass('is-invalid', !!error)
            .find('strong').text(error ? 'Unavailable selection' : (isCurrentSelection ? 'Current schedule' : 'New schedule')).end()
            .find('span').text(startText + ' – ' + endText);
    }
    $('#id_frm_res_start').text(startText);
    $('#id_frm_res_finish').text(endText);
    $('#id_res_time_duration').text(rescheduleFormatDuration(endMinute - startMinute));
    $('#id_frm_res_start_input').val(date + ' ' + startText);
    $('#id_frm_res_end_input').val(date + ' ' + endText);
    gRescheduleHasDraft = !isCurrentSelection;
    $('.reschedule-time-range').toggleClass('is-invalid', !!error);
    var message = isCurrentSelection
        ? 'Current schedule. Click and drag to draw a replacement; nothing changes until you save.'
        : (error || 'New schedule is available. Select Reschedule Meeting to save it.');
    $('#id_res_time_message').text(message).toggleClass('is-error', !!error);
    $('#id_btn_reschedule_action').prop('disabled', !!error || !!isCurrentSelection);
}

function rescheduleMinuteFromPointer(track, event) {
    var policy = gRescheduleTimePolicy;
    if (!policy) return null;
    var rect = track.getBoundingClientRect();
    var ratio = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
    return Math.max(policy.workStart, Math.min(policy.workEnd - 15, Math.round((policy.workStart + ratio * (policy.workEnd - policy.workStart)) / 15) * 15));
}

$(document).on('pointerdown', '.reschedule-day-track', function(event) {
    if (event.button !== undefined && event.button !== 0) return;
    var startMinute = rescheduleMinuteFromPointer(this, event);
    if (startMinute === null) return;
    gRescheduleDragSelection = { track: this, anchor: startMinute, pointerId: event.pointerId };
    if (this.setPointerCapture && event.pointerId !== undefined) this.setPointerCapture(event.pointerId);
    applyRescheduleSlotSelection(startMinute, startMinute + 15);
    event.preventDefault();
});

$(document).on('pointermove', function(event) {
    var drag = gRescheduleDragSelection;
    if (!drag || (drag.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
    var current = rescheduleMinuteFromPointer(drag.track, event);
    if (current === null) return;
    var startMinute = Math.min(drag.anchor, current);
    var endMinute = Math.max(drag.anchor, current) + 15;
    applyRescheduleSlotSelection(startMinute, endMinute);
    event.preventDefault();
});

$(document).on('pointerup pointercancel', function(event) {
    if (!gRescheduleDragSelection || (gRescheduleDragSelection.pointerId !== undefined && event.pointerId !== gRescheduleDragSelection.pointerId)) return;
    gRescheduleDragSelection = null;
});

function rescheduleMeeting(t) {
    var date = t.data('date');
    var booking_id = t.data('booking_id');
    var room_name = t.data('room_name');
    var room_id = t.data('room_id');
    var start = t.data('start');
    var end = t.data('end');
    var name = t.data('name');
    var fallbackRoom = Array.isArray(roomCollection) ? roomCollection.find(function(room) {
        return String(room.radid || room.id || room.room_id) === String(room_id);
    }) : null;
    var suppliedRoomPolicy = {
        work_day: t.data('work_day'),
        work_start: t.data('work_start'),
        work_end: t.data('work_end')
    };
    gRescheduleTimePolicy = reschedulePolicyFromRoom((suppliedRoomPolicy.work_start || suppliedRoomPolicy.work_day) ? suppliedRoomPolicy : fallbackRoom);
    gRescheduleOriginalDuration = Math.max(15, moment(end).diff(moment(start), 'minutes') || 30);
    $('#id_frm_res_timezone').val(moment.tz.guess(true));
    $('#id_frm_res_booking_id').val(booking_id);
    $('#id_frm_res_start_input').val(start)
    $('#id_frm_res_end_input').val(end)
    // var display_button_start = moment(start).format("hh:mm A");
    // var display_button_end = moment(end).format("hh:mm A");
    var display_button_start = moment(start).format("HH:mm");
    var display_button_end = moment(end).format("HH:mm");
    var startDate = new Date(date)
    $('#id_frm_res_date').val(date);
    $('#id_frm_res_date_dummy').val(moment(startDate).format(' D MMMM YYYY'));
    $('#id_res_text_name').html(name);
    $('#id_res_text_name_clone').html(name);
    $('#id_frm_res_start').html(display_button_start);
    $('#id_frm_res_finish').html(display_button_end);
    resetRescheduleTimeline('Loading room availability...');
    setRescheduleTimeButtonsState(true);
    activeResDatepicker(booking_id, room_id)
    checkBookingDateRes(booking_id, date, room_id, "");
    $('#id_mdl_reschedule').modal('show');
}

function setRescheduleTimeButtonsState(disabled) {
    var target = document.getElementById('id_res_time_slider');
    if (target) {
        if (disabled) target.setAttribute('disabled', true);
        else target.removeAttribute('disabled');
    }
    $('#id_btn_reschedule_action').prop('disabled', disabled);
}

function activeResDatepicker(booking_id, room_id) {
    var endDate = moment().add(365, 'days');
    var startDate = moment().add(0, 'days');
    $('#id_frm_res_date_dummy').off('changeDate.rescheduleTimeline').datepicker({
        autoclose: true,
        todayHighlight: true,
        toggleActive: true,
        startDate: new Date(startDate),
        endDate: new Date(endDate),
        format: "dd MM yyyy",
        beforeShowDay: function(value) {
            return isRescheduleWorkingDay(moment(value), gRescheduleTimePolicy);
        }
    }).on('changeDate.rescheduleTimeline', function(e) {
        var tm = moment(e.date).format('YYYY-MM-DD');
        var dates = moment(e.date).format(' D MMMM YYYY');
        var date = tm;
        $('#id_frm_res_date_dummy').val(dates);
        $('#id_frm_res_date').val(tm);
        resetRescheduleTimeline('Loading room availability...');
        checkBookingDateRes(booking_id, date, room_id, "changed");
    })
}

function checkBookingDateRes(bookid = "", date = "", radid = "", status = "") {
    var bs = $('#id_baseurl').val();
    // var url = bs + "booking/check/res-date/booking/" + bookid + "/" + date + "/" + radid;
    var url = bs + ajax.url.get_check_reschedule_date + "/" + bookid + "/" + date + "/" + radid;
    $.ajax({
        url: url,
        type: "GET",
        dataType: "json",
        beforeSend: function() {
            $('#id_loader').html('<div class="linePreloader"></div>');
            Swal.fire({
                title: 'Please Wait !',
                html: 'Process saving',
                allowOutsideClick: false,
                onBeforeOpen: () => {
                    Swal.showLoading()
                },
            });
        },
        success: function(data) {
            $('#id_loader').html('');
            Swal.close();
            if (data.status == "success") {
                var col = data.collection;
                if (!Array.isArray(col) || col.length < 1) {
                    resetRescheduleTimeline('Room unavailable on this day.');
                    $('#id_res_time_message').addClass('is-error');
                    $('#id_frm_res_start_input,#id_frm_res_end_input').val('');
                    return;
                }

                gTimeSelectBookingRes = col;
                var datatime = reStructureSchedule(col);
                var item = col[0];
                var policy = reschedulePolicyFromRoom(item);
                policy.timeData = Array.isArray(datatime) ? datatime : [];
                renderRescheduleTimeline(policy, status === "");
            } else {
                setRescheduleTimeButtonsState(true);
                var msg = "Your session is expired, login again !!!";
                showNotification('alert-danger', msg, 'top', 'center')
            }
        },
        error: function(xhr, status, error) {
            setRescheduleTimeButtonsState(true);
            $('#id_res_time_message').text('Could not load room availability.').addClass('is-error');
            errorAjax(xhr, status, error);
        }
    })
}

function reStructureSchedule(colll) {
    if (colll.length <= 0) {
        return null;
    }
    var getDatatime = colll[0]['datatime'];
    for (var x in getDatatime) {
        var numIndex = x;
        for (var rr in colll) {
            var tmp_data = colll[rr]['datatime'][numIndex];
            // console.log(tmp_data);
            if (tmp_data.book == 1 || tmp_data.book == "1") {
                getDatatime[numIndex]['book'] = "1";
            }
        }

    }
    return getDatatime;
}

function openAlertPilihRes(t) {
    var ele = t.data('id');
    var roomNum = 0; // first
    var timeType = t.data('type');
    var selectRoom = gTimeSelectBookingRes[0]; // first
    if (!selectRoom || !Array.isArray(selectRoom['datatime']) || selectRoom['datatime'].length <= 0) {
        Swal.fire('Attention !!!', 'Available time is still loading, please try again in a moment.', 'warning');
        return;
    }
    var timeArray = selectRoom['datatime'];
    var start = selectRoom['work_start'];
    var end = selectRoom['work_end'];
    // var text = gBookingCrt['date'] == "today" ? "" : gBookingCrt['date'];
    var html = '';
    var getdate = $('#id_frm_res_date').val();
    html += '<table class="table table-hover select" >';
    html += '<tbody>';
    var bookqueue = false;
    $.each(timeArray, (index, item) => {
        var tnow = moment().format('hh:mm') + ":00";
        var checkData = checkThatTimeRoomRes(timeArray, index, item, start, end, getdate);
        var date = moment().format('YYYY-MM-DD');
        // var display_text = moment(date + " " + item.time_array).format("hh:mm A");
        var display_text = moment(date + " " + item.time_array).format("HH:mm");
        if (checkData) {
            if (item.book > 0) {
                bookqueue = true;
            }
            if (timeType == "end") {

                if (bookqueue == true) {
                    html += '<tr class="disabled" ><td>' + display_text + '</td></tr>';
                } else {
                    var strStart = $('#id_frm_res_start_input').val()
                    var timestart = moment(strStart).format('hh:mm') + ":00";
                    var unixTimeStart = moment(date + " " + timestart).format('X');
                    var unixTimeEnd = moment(date + " " + item.time_array).format('X');
                    // console.log(timestart, item.time_array)
                    if (unixTimeStart > unixTimeEnd || unixTimeStart == unixTimeEnd) {
                        html += '<tr class="disabled" ><td>' + display_text + '</td></tr>';
                    } else {
                        html += '<tr data-timeType="' + timeType + '" data-ele="' + ele + '" \
                        class="" data-timenum="' + index + '"  \
                        data-value="' + item.time_array + '"   \
                        data-text="' + display_text + '" data-roomnum="' + roomNum + '" \
                        onclick="setTimeCrtBookingInsideRes($(this))" \
                        style="cursor:pointer;" ><td>' + display_text + '</td></tr>';
                    }
                }
            } else {
                // start
                html += '<tr data-timeType="' + timeType + '" data-ele="' + ele + '" \
                    class="" data-timenum="' + index + '"  \
                    data-value="' + item.time_array + '"   \
                    data-text="' + display_text + '" data-roomnum="' + roomNum + '" \
                    onclick="setTimeCrtBookingInsideRes($(this))" \
                    style="cursor:pointer;" ><td>' + display_text + '</td></tr>';
            }

        } else {
            html += '<tr class="disabled" ><td>' + display_text + '</td></tr>';
        }
    });
    html += '</tbody>';
    html += '</table>';
    Swal.fire({
        title: 'Choose Time',
        icon: 'info',
        html: html,
        showCloseButton: true,
        focusConfirm: false,
        confirmButtonText: 'Close!',
        confirmButtonAriaLabel: 'Close!',
    });
}

function checkThatTimeRoomRes(timerange, index, thattime, start, end, pick = "") {
    // console.log(pick);
    var datenow = moment().format('YYYY-MM-DD');
    var date = moment().format('YYYY-MM-DD');
    var now = moment().format('HH:mm');
    var unixStart = moment(pick + " " + start).format('X');
    var unixEnd = moment(pick + " " + end).format('X');
    var timeactive = false;
    var unixNow = moment(pick + " " + now).format('X');

    var completeTime = pick + " " + thattime.time_array;
    var unixTime = moment(completeTime).format('X');
    // console.log(pick,datenow)
    var indexGet = index + 1;
    if (indexGet >= timerange.length) {

        return timeactive;
    }
    if (pick == datenow) {
        // today
        // console.log(unixStart , unixTime, unixEnd);
        if (timerange[index]['book'] == 0) {
            if (unixStart <= unixTime && unixEnd >= unixTime) {
                // cek bahwa waktu diantara jam buka dan tutup
                if (unixTime > unixNow) {
                    // cek bahwa waktu ini lewat
                    if (timerange[index]['book'] == 0) {
                        timeactive = true;
                    } else {

                    }
                }
            }
        }
    } else {
        // other day
        if (timerange[index]['book'] == 0) {
            if (unixStart <= unixTime && unixEnd >= unixTime) {
                timeactive = true;

            }
        }
    }

    return timeactive;
}

function checkNowTimeRoomRes(timerange, start, end, pick = "") {
    var date = moment().format('YYYY-MM-DD');
    var now = moment().format('HH:mm');
    var unixStart = moment(date + " " + start).format('X');
    var unixEnd = moment(date + " " + end).format('X');
    var timeactive = null;
    var unixNow = moment(date + " " + now).format('X');
    if (timerange != null) {
        $.each(timerange, (index, item) => {
            var completeTime = date + " " + item.time_array;
            var unixTime = moment(completeTime).format('X');
            if (item.book == 0) {
                // cek waktu belum terbooking
                if (unixStart <= unixTime && unixEnd > unixTime) {
                    // cek bahwa waktu diantara jam buka dan tutup
                    if (unixTime > unixNow || pick != "today") {
                        // cek bahwa waktu ini lewat
                        if (timerange[index + 1]['book'] == 0) {
                            // 30 or 60 MIN
                            timeactive = index;
                            return false;
                        } else {
    
                        }
                    }
                }
            }
        });
    }
    return timeactive;
}

function setTimeCrtBookingInsideRes(t) {
    var ele = t.data('ele');
    var roomnum = t.data('roomnum');
    var text = t.data('text');
    var value = t.data('value');
    var timenum = t.data('timenum');
    var timeType = t.data('timetype');
    var ddd = moment().format("YYYY-MM-DD");
    var valueOri = "";
    var html = "";
    var selectRoom = gTimeSelectBookingRes[0]; // first
    var timeArray = selectRoom['datatime'];
    var dddd = [];
    if (timeType == "end") {
        var str = $('#id_frm_res_start_input').val()
        var stsp = str.split(" ");
        var stdate = stsp[0];
        var dtt = $('#id_frm_res_date').val();
        // $('#id_frm_res_end_input').val(dtt + " " +value);
        var endtime = timeArray[timenum];
        var sttmoment = moment(str).format("YYYY-MM-DD HH:mm");
        var endmoment = moment(stdate + " " + endtime.time_array).format("YYYY-MM-DD HH:mm");
        var nnn = 0;
        $.each(timeArray, (index, item) => {
            var ttmm = moment(stdate + " " + item.time_array).format("YYYY-MM-DD HH:mm");
            if (ttmm > sttmoment && ttmm < endmoment) {
                if (item.book == "1" || item.book == 1) {
                    nnn++;
                    dddd.push(item)
                }
            }
        })
        if (nnn > 1) {
            Swal.fire('Attention !!!', 'Time is used up, change your time!', 'warning')
        } else {
            if (sttmoment == endmoment) {
                Swal.fire('Attention !!!', 'Finish/End time must more than start time', 'warning')
            } else {
                // var elemantHtml = moment(ddd + " " + value).format("hh:mm A");
                var elemantHtml = moment(ddd + " " + value).format("HH:mm");
                $('#' + ele).html(elemantHtml);
                $('#id_frm_res_end_input').val(dtt + " " + value);
                Swal.close();
                // Swal.fire('Attention !!!','Time is used up, change your time!','warning')
            }

        }

    } else {
        var dtt = $('#id_frm_res_date').val();
        $('#id_frm_res_start_input').val(dtt + " " + value)
        // var elemantHtml = moment(ddd + " " + value).format("hh:mm A");
        var elemantHtml = moment(ddd + " " + value).format("HH:mm");
        $('#' + ele).html(elemantHtml);

        $('#id_frm_res_finish').html(" --:-- ");
        $('#id_frm_res_end_input').val("");
        Swal.close();
    }

}

function clickSubmit(ele) {
    $('#' + ele).click();
}

function cancelMeeting(t) {
    var id = t.data('id');
    var booking_id = t.data('booking_id');
    var name = t.data('name');
    var form = new FormData();
    form.append('id', id);
    form.append('booking_id', booking_id);
    form.append('name', name);
    Swal.fire({
        title: 'Are you sure want cancel ' + name + ' of meeting?',
        text: "You will cancel the data booking " + name + " !",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Cancel Meeting !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            Swal.fire({
                title: 'Reason for Cancellation',
                input: "text",
                inputAttributes: {
                    autocapitalize: "off",
                },
                showCancelButton: true,
                confirmButtonColor: '#3085d6',
                cancelButtonColor: '#d33',
                confirmButtonText: 'Submit',
                cancelButtonText: 'Close !',
                reverseButtons: true,
                preConfirm: (result) => {
                    if (result == "" || result == null) {
                        return Swal.showValidationMessage(`Reason for Cancellation is required`);
                    }
                }
            }).then((result) => {
                if (result.value !== undefined) {
                    var reason = result.value;
                    form.append('reason', reason);
                    var bs = $('#id_baseurl').val();
                    $.ajax({
                        // url: bs + "booking/post/cancelbook",
                        url: bs + ajax.url.post_cancel_booking,
                        type: "POST",
                        data: form,
                        processData: false,
                        contentType: false,
                        dataType: "json",
                        beforeSend: function() {
                            $('#id_loader').html('<div class="linePreloader"></div>');
                            Swal.fire({
                                title: 'Please Wait !',
                                html: 'Process to cancel meeting',
                                allowOutsideClick: false,
                                onBeforeOpen: () => {
                                    Swal.showLoading()
                                },
                            });
                        },
                        success: function(data) {
                            Swal.close();
                            $('#id_loader').html('');
                            if (data.status == "success") {
                                showNotification('alert-success', "Success: canceled " + name, 'top', 'center')
                                // init();
                                reloadTable();
                            } else {
                                showNotification('alert-danger', "Cancel " + name + " meeting is failed!!!", 'bottom', 'left')
                            }
                        },
                        error: errorAjax,
                    });
                }
            });
        } 
    });
}

function cancelMeetingTraining(t) {
    var id = t.data('id');
    var booking_id = t.data('booking_id');
    var name = t.data('name');
    var form = new FormData();
    form.append('id', id);
    form.append('booking_id', booking_id);
    form.append('name', name);
    Swal.fire({
        title: 'Are you sure want cancel ' + name + ' of meeting?',
        text: "You will cancel the data booking " + name + " !",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Cancel Meeting !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            Swal.fire({
                // title: 'Are you sure want cancel ' + name + ' of meeting?',
                // text: "You will cancel the data booking " + name + " !",
                type: "warning",
                showCancelButton: true,
                confirmButtonColor: '#3085d6',
                cancelButtonColor: '#3085d6',
                confirmButtonText: 'Just This Meeting !',
                cancelButtonText: 'Cancel All Meeting !!',
                reverseButtons: true
            }).then((result) => {
                if (result.value == undefined) {
                    form.append('is_all', true);
                } else {
                    form.append('is_all', false);
                }

                Swal.fire({
                    title: 'Reason for Cancellation',
                    input: "text",
                    inputAttributes: {
                        autocapitalize: "off",
                    },
                    showCancelButton: true,
                    confirmButtonColor: '#3085d6',
                    cancelButtonColor: '#d33',
                    confirmButtonText: 'Submit',
                    cancelButtonText: 'Close !',
                    reverseButtons: true,
                    preConfirm: (result) => {
                        if (result == "" || result == null) {
                            return Swal.showValidationMessage(`Reason for Cancellation is required`);
                        }
                    }
                }).then((result) => {
                    if (result.value !== undefined) {
                        var reason = result.value;
                        form.append('reason', reason);
                        var bs = $('#id_baseurl').val();
                        $.ajax({
                            // url: bs + "booking/post/cancelbook",
                            url: bs + ajax.url.post_cancel_all_booking,
                            type: "POST",
                            data: form,
                            processData: false,
                            contentType: false,
                            dataType: "json",
                            beforeSend: function() {
                                $('#id_loader').html('<div class="linePreloader"></div>');
                                Swal.fire({
                                    title: 'Please Wait !',
                                    html: 'Process to cancel meeting',
                                    allowOutsideClick: false,
                                    onBeforeOpen: () => {
                                        Swal.showLoading()
                                    },
                                });
                            },
                            success: function(data) {
                                Swal.close();
                                $('#id_loader').html('');
                                if (data.status == "success") {
                                    showNotification('alert-success', "Success: canceled " + name, 'top', 'center')
                                    // init();
                                    reloadTable();
                                } else {
                                    showNotification('alert-danger', "Cancel " + name + " meeting is failed!!!", 'bottom', 'left')
                                }
                            },
                            error: errorAjax,
                        });
                    }
                });
            });
        }
    });
}

function extendMeeting(t) {
    var date = t.data('date');
    var booking_id = t.data('booking_id');
    var room_name = t.data('room_name');
    var room_id = t.data('room_id');
    var start = t.data('start');
    var end = t.data('end');
    var name = t.data('name');
    var bs = $('#id_baseurl').val();
    $.ajax({
        // url: bs + "booking/get/extend-meeting",
        url: bs + ajax.url.get_check_extendmeeting_time,
        type: "GET",
        data: {
            booking_id: booking_id,
            time: moment().format("HH:mm:ss"),
            date: moment().format('YYYY-MM-DD'),
        },
        dataType: "json",
        beforeSend: function() {
            $('#id_loader').html('<div class="linePreloader"></div>');
            Swal.fire({
                title: 'Please Wait !',
                html: 'Process to extend meeting',
                allowOutsideClick: false,
                onBeforeOpen: () => {
                    Swal.showLoading()
                },
            });

        },
        success: function(data) {
            Swal.close();
            $('#id_loader').html('');
            if (data.status == "success" && Array.isArray(data.collection) && data.collection.length > 0) {
                var dt = data.collection.filter((item) => item.book == "0" || item.book == 0);
                var html = "";
                html += '<table class="table table-hover select" >';
                html += '<tbody>';
                $.each(dt, (index, item) => {
                    html += '<tr data-name="' + name + '" data-booking_id="' + booking_id + '" data-index="' + index + '"  data-duration="' + item.duration + '"   onclick="setExtendTimeBooking($(this))" style="cursor:pointer;" ><td>' + item.duration + ' mins</td></tr>';
                });
                html += '</tbody>';
                html += '</table>';
                Swal.fire({
                    title: 'Extend Time of ' + name,
                    // icon: 'info',
                    html: html,
                    showCloseButton: true,
                    focusConfirm: false,
                    confirmButtonText: 'Close',
                    confirmButtonAriaLabel: 'Close',
                })
                // gAlocation = data.collection;
            } else {
                Swal.fire({
                    icon: 'info',
                    title: 'Extend Time not available',
                    text: data.message || 'No safe extend slot is available.',
                    showCloseButton: true,
                    confirmButtonText: 'Close',
                })
            }
            // gBookingCrt['change'] = ;

        },
        error: errorAjax
    })
}

function setExtendTimeBooking(t) {
    var booking_id = t.data('booking_id');
    var duration = t.data('duration');
    var index = t.data('index');
    var name = t.data('name');
    var form = new FormData();
    form.append('booking_id', booking_id);
    form.append('index', index);
    form.append('extend', duration);
    form.append('name', name);
    Swal.fire({
        title: 'Are you sure want extend ' + name + ' of meeting?',
        text: "You will extend the data booking " + name + " !",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Extend Meeting !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            var bs = $('#id_baseurl').val();
            $.ajax({
                // url: bs + "booking/post/extend-book",
                url: bs + ajax.url.post_set_extendmeeting,
                type: "POST",
                data: form,
                processData: false,
                contentType: false,
                dataType: "json",
                beforeSend: function() {
                    $('#id_loader').html('<div class="linePreloader"></div>');
                    Swal.fire({
                        title: 'Please Wait !',
                        html: 'Process to extend meeting',
                        allowOutsideClick: false,
                        onBeforeOpen: () => {
                            Swal.showLoading()
                        },
                    });
                },
                success: function(data) {
                    Swal.close();
                    $('#id_loader').html('');
                    if (data.status == "success") {
                        showNotification('alert-success', "Success: extended " + name, 'top', 'center')
                        // init();
                        reloadTable();
                    } else {
                        showNotification('alert-danger', "Extend " + name + " meeting is failed!!!", 'bottom', 'left')
                    }
                },
                error: errorAjax,
            })
        } else {

        }
    })
}

function endMeeting(t) {
    var id = t.data('id');
    var booking_id = t.data('booking_id');
    var name = t.data('name');
    var form = new FormData();
    form.append('id', id);
    form.append('booking_id', booking_id);
    form.append('name', name);
    form.append('user', false);

    Swal.fire({
        title: 'Are you sure want end ' + name + ' of meeting?',
        text: "You will end the data booking " + name + " !",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'End Meeting !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            var bs = $('#id_baseurl').val();
            $.ajax({
                // url: bs + "booking/post/endbook",
                url: bs + ajax.url.post_end_meeting,
                type: "POST",
                data: form,
                processData: false,
                contentType: false,
                dataType: "json",
                beforeSend: function() {
                    $('#id_loader').html('<div class="linePreloader"></div>');
                    Swal.fire({
                        title: 'Please Wait !',
                        html: 'Process to end meeting',
                        allowOutsideClick: false,
                        onBeforeOpen: () => {
                            Swal.showLoading()
                        },
                    });
                },
                success: function(data) {
                    Swal.close();
                    $('#id_loader').html('');
                    if (data.status == "success") {
                        showNotification('alert-success', "Success: ended " + name, 'top', 'center')
                        // init();
                        reloadTable();
                    } else {
                        showNotification('alert-danger', "End " + name + " meeting is failed!!!", 'bottom', 'left')
                    }
                },
                error: errorAjax,
            })
        } else {

        }
    })
}

function clickPIC(t) {
    let row = t.parents("tr");
    let item = row.data("bookingData");
    var id = t.data('id');
    var bs = $('#id_baseurl').val();
    $.ajax({
        // url: bs + "booking/get/data/pic/" + id,
        url: bs + ajax.url.get_pic_by_bookingid + "/" + id,
        type: "GET",
        dataType: "json",
        beforeSend: function() {},
        success: function(data) {
            if (data['status'] == "success") {
                var item = data.collection;

                var html = `
                    <style>
                        .swal-section-title {
                            font-size: 18px;
                            font-weight: 600;
                            margin-bottom: 12px;
                            border-left: 4px solid #3b82f6;
                            padding-left: 10px;
                        }
                        .swal-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 15px;
                            font-size: 13px;
                        }
                        .swal-table th {
                            width: 160px;
                            background: #f5f7fa;
                            padding: 8px 10px;
                            border: 1px solid #e3e7ee;
                            text-align: left;
                            font-weight: 600;
                        }
                        .swal-table td {
                            padding: 8px 10px;
                            border: 1px solid #e3e7ee;
                        }
                        .swal-table.striped tbody tr:nth-child(even) {
                            background-color: #fafafa;
                        }
                        .swal2-popup {
                            width: 60em !important;   
                        }
                        .center {
                            text-align: center;
                        }
                    </style>

                    <div style="margin-top:5px; text-align:left;">
                        ${renderOrganizerInfo(item)}
                    </div>
                `;

                setTimeout(function() {
                    Swal.fire({
                        html: html,
                        showCloseButton: true,
                        focusConfirm: false,
                        confirmButtonText: 'C L O S E',
                        confirmButtonAriaLabel: 'C L O S E',
                    })
                }, 0)
            }
        }

    });
}

function renderOrganizerInfo(item) {

    const npo = (!item.no_phone || item.no_phone === "null") ? "-" : item.no_phone;
    const ext = (!item.no_ext || item.no_ext === "null") ? "-" : item.no_ext;

    return `
        <div class="swal-section-title">Organizer Information</div>

        <table class="swal-table striped">
            <tbody>
                <tr>
                    <th style="width:30px !important;">Name</th>
                    <td>${item.name}</td>
                </tr>
                <tr>
                    <th style="width:30px !important;">Email</th>
                    <td>${item.email}</td>
                </tr>
                <tr>
                    <th style="width:30px !important;">Phone</th>
                    <td>${npo}</td>
                </tr>
                <tr>
                    <th style="width:30px !important;">NRP</th>
                    <td>${item.nik_display}</td>
                </tr>
            </tbody>
        </table>
    `;
}


function openPartispant(t) {
    let row = t.parents("tr");
    let item = row.data("bookingData");
    let title = t.data('title');

    clearTable($('#tbldataInternal'));
    clearTable($('#tbldataEksternal'));
    let colin = item.attendees_list.internal_attendess;
    let colek = item.attendees_list.external_attendess;

    console.log('colin', colin);
    console.log('colek', colek)
    let htmlin = '';
    let htmlek = '';
    let nnn = 0;
    let mmm = 0;
    $('#id_partisipant_title').html(title)
    $.each(colin, function(index, item) {
        nnn++;
        var stt = "";
        switch (item.attendance_status) {
            case "1":
                stt = "Attend";
                break;

            case "2":
                stt = "No Attend";
                break;
        
            default:
                stt = "-";
                break;
        }
        stt = item.execute_attendance == 0 ? "" : stt;
        htmlin += '<tr>'
        htmlin += '<td>' + nnn + '</td>';
        htmlin += '<td>' + (item.employee_name == null ? "" : item.employee_name.toUpperCase()) + '</td>';
        htmlin += '<td >' + (item.employee_email == null ? "" : item.employee_email) + '</td>';
        htmlin += '<td >' + (item.employee_phone == null ? "" : item.employee_phone) + '</td>';
        htmlin += '<td >' + (item.employee_extnum == null ? "" : item.employee_extnum) + '</td>';
        htmlin += '<td>' + stt + '</td>';
        htmlin += '</tr>'
    })
    $.each(colek, function(index, item1) {
        mmm++;
        var stt = "";
        switch (item.attendance_status) {
            case "1":
                stt = "Attend";
                break;

            case "2":
                stt = "No Attend";
                break;
        
            default:
                stt = "-";
                break;
        }
        stt = item1.execute_attendance == 0 ? "" : stt;
        htmlek += '<tr>'
        htmlek += '<td>' + mmm + '</td>';
        htmlek += '<td>' + (item1.name == null ? "" : item1.name.toUpperCase()) + '</td>';
        htmlek += '<td>' + (item1.email == null ? "" : item1.email) + '</td>';
        htmlek += '<td>' + (item1.company == null ? "" : item1.company) + '</td>';
        htmlek += '<td>' + stt + '</td>';
        htmlek += '</tr>'
    })
    $('#tbldataInternal tbody').html(htmlin)
    $('#tbldataEksternal tbody').html(htmlek)
    initTable($('#tbldataInternal'));
    initTable($('#tbldataEksternal'));
    $('#id_loader').html('');
    $('#id_mdl_partisipant').modal('show');
}

function initTable(selector) {
    if ($.fn.DataTable.isDataTable(selector)) {
        selector.DataTable().destroy();
    }

    selector.DataTable({
        "fixedHeader": true,
        paging: true,
        searching:        true,
        info: false,
        order: [
            [0, "asc"]
        ],
        fixedColumns: {
            leftColumns: 1,
            rightColumns: 1
        },
        columnDefs: [{
                orderable: true,
                targets: 0,
                searchable: false,
            },
            
        ],
    })
}

function clearTable(selector) {
    if ($.fn.DataTable.isDataTable(selector)) {
        selector.DataTable().clear().destroy();
    }
    selector.find("tbody").empty();
}

function openAttendStatus(t) {
    const row = t.parents("tr");
    const item = row.data("bookingData");
    const booking_id = item.booking_id;
    const nik = app.auth.nik;

    var form = new FormData();
    form.append('booking_id', booking_id);
    form.append('nik', nik);

    Swal.fire({
        title: 'Please confirm your attendance for the following event',
        type: "info",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        confirmButtonText: 'Attend',
        cancelButtonColor: '#d33',
        cancelButtonText: 'Decline',
        reverseButtons: true
    }).then((result) => {
        let status = result.value ? 1 : 2;
        form.append('status', status);

        let message = status == 1 ? "Note (Optional)" : "Reason for Not Attending";
        Swal.fire({
            title: message,
            input: "text",
            inputAttributes: {
                autocapitalize: "off",
            },
            showCancelButton: true,
            confirmButtonColor: '#3085d6',
            cancelButtonColor: '#d33',
            confirmButtonText: 'Submit',
            cancelButtonText: 'Close !',
            reverseButtons: true,
            preConfirm: (result) => {
                if (status == 2 && (result == "" || result == null)) {
                    return Swal.showValidationMessage(`Reason for Cancellation is required`);
                }
            }
        }).then((result) => {
            if (result.value !== undefined) {
                let bs = $('#id_baseurl').val();
                
                let attendance_reason = result.value;
                form.append('attendance_reason', attendance_reason);
    
                $.ajax({
                    url: bs + ajax.url.post_confirm_attendance,
                    type: "POST",
                    data: form,
                    processData: false,
                    contentType: false,
                    dataType: "json",
                    beforeSend: function() {
                        $('#id_loader').html('<div class="linePreloader"></div>');
                        Swal.fire({
                            title: 'Please Wait !',
                            html: 'Process to cancel meeting',
                            allowOutsideClick: false,
                            onBeforeOpen: () => {
                                Swal.showLoading()
                            },
                        });
                    },
                    success: function(data) {
                        Swal.close();
                        $('#id_loader').html('');
                        if (data.status == "success") {
                            showNotification('alert-success', "Your attendance has been successfully confirmed! ", 'top', 'center');
                            // init();
                            reloadTable();
                        } else {
                            showNotification('alert-danger', "Failed to confirm attendance. Please try again.", 'bottom', 'left')
                        }
                    },
                    error: errorAjax,
                });
            }
        });
    });
}

$('#id_mdl_additional_partisipant').on('hidden.bs.modal', function (e) {
    if (!isAdditionalPartisipantManualOpen) {
        $("#id_frm_additional_booking_id").val("");
        
        gEmployeesSelectedArray = [];
        gEmployeesSelected = [];
        gEmployeesRegistered = [];
        $('#id_list_tbl_additional_participant tbody').html('');

        gPartisipantManual = [];
        $('#id_list_tbl_additional_participant_manual tbody').html("");
    }
});

function addInvitation(t) {
    const row = t.parents("tr");
    const item = row.data("bookingData");

    $("#id_frm_additional_booking_id").val(item.booking_id);

    if  (item.attendees_list.internal_attendess.length > 0)
    {
        gEmployeesSelectedArray = [];
        gEmployeesSelected = [];
        gEmployeesRegistered = item.attendees_list.internal_attendess.map(item => item.nik);
        reloadAdditionalPartisipant();
    }

    $("#id_mdl_additional_partisipant").modal({
        backdrop: 'static',
        keyboard: false
    });
}

function clickPartisipantAdditional(t) {
    var value = $('#id_frm_additional_participant').val()
    if (value != null) {
        $.each(value, (index, item) => {
            if (item != "") {
                gEmployeesSelected.push(item);
                for (var x in employeeCollection) {
                    if (employeeCollection[x].nik == item) {
                        gEmployeesSelectedArray.push(employeeCollection[x]);
                        break;
                    }
                }
            }
    
        })
        reloadAdditionalPartisipant();
        reloadAdditionalPartisipantSelected();
    }
}

function reloadAdditionalPartisipant() {
    let concatEmployeeSelected = gEmployeesRegistered
                                    .concat(gEmployeesSelected)
                                    .filter((value, index, self) => self.indexOf(value) === index);
    // var htmlEmp = '<option value=""></option>';
    var htmlEmp = '';
    $.each(employeeCollection, (index, item) => {
        if (concatEmployeeSelected.indexOf(item.nik) < 0) {
            htmlEmp += '<option value="' + item.nik + '">' + item.name + ' - ' + item.department_name + '</option>';
        }
    });
    $('#id_frm_additional_participant').html(htmlEmp);
    select_enable();
}

function reloadAdditionalPartisipantSelected() {
    var htmlEmp = '';
    $.each(gEmployeesSelected, (index, item) => {
        htmlEmp += '<tr id="id_tr_id_' + item + '" data-id="' + item + '">';
        htmlEmp += '<td style="width: 90%;">' + gEmployeesSelectedArray[index].name + '</td>';
        htmlEmp += '<td>\
            <button data-item="' + item + '" onclick="removeAdditionalParticipant($(this))" type="button" class="btn bg-red btn-sm waves-effect">\
                <i class="material-icons" >delete</i> \
            </button>\
        </td>';
        htmlEmp += '</tr>';
    });
    $('#id_list_tbl_additional_participant tbody').html(htmlEmp);
}

function removeAdditionalParticipant(t) {
    var item = t.data('item');
    var idtr = '#id_tr_id_' + item;
    var removeN = gEmployeesSelected.indexOf(item);
    gEmployeesSelected.splice(removeN, 1);
    gEmployeesSelectedArray.splice(removeN, 1);
    $(idtr).remove().delay(200);
    reloadAdditionalPartisipant();
}

function clickAdditionalPartisipantManualOpen(tp = "", dd = 0) {
    isAdditionalPartisipantManualOpen = true;
    $('#id_mdl_additional_partisipant').modal('hide');

    if (tp == "update") {
        var name = gPartisipantManual[dd]['name'];
        var email = gPartisipantManual[dd]['email'];
        var company = gPartisipantManual[dd]['company'];
        var position = gPartisipantManual[dd]['position'];
    } else {
        var name = "";
        var email = "";
        var company = "";
        var position = "";
    }
    var html = '<form id="id_frm_crt_manual" >\
                        <label for="id_frm_crt_manual_name">NAME</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off" value="' + name + '" required type="text" id="id_frm_crt_manual_name" class="form-control" placeholder="Enter the name">\
                            </div>\
                        </div>\
                        <label for="id_frm_crt_manual_email">EMAIL</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off"  value="' + email + '" type="email" id="id_frm_crt_manual_email" class="form-control" placeholder="Enter the email address">\
                            </div>\
                        </div>\
                        <label for="id_frm_crt_manual_org">COMPANY/ORGANIZATION</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off" value="' + company + '"  required type="text" id="id_frm_crt_manual_company" class="form-control" placeholder="Enter the company/organization">\
                            </div>\
                        </div>\
                        <label for="id_frm_crt_manual_position">POSITION</label>\
                        <div class="form-group">\
                            <div class="form-line">\
                                <input autocomplete="off" value="' + position + '"  type="text" id="id_frm_crt_manual_position" class="form-control" placeholder="Enter the position">\
                            </div>\
                        </div>\
                        <br>\
                        <button style="display:none;" id="id_btn_crt_manual" class="btn btn-primary m-t-15 waves-effect">LOGIN</button>\
                    </form>';
    Swal.fire({
        title: 'Add external attendees',
        html: html,
        focusConfirm: false,
        showConfirmButton: true,
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        reverseButtons: true,
        confirmButtonText: tp == "update" ? "Update !" : 'Add !',
        confirmButtonAriaLabel: 'manually!',
        preConfirm: function(r) {
            if ($('#id_frm_crt_manual').valid()) {
                return true;
            } else {
                return false;
            }
        }
    }).then((result) => {
        if (result.value) {
            var data = {
                name: $('#id_frm_crt_manual_name').val(),
                email: $('#id_frm_crt_manual_email').val(),
                company: $('#id_frm_crt_manual_company').val(),
                position: $('#id_frm_crt_manual_position').val(),
            }
            if (tp == "update") {
                gPartisipantManual[dd] = data;
            } else {

                gPartisipantManual.push(data);
            }
            reloadAdditionalPartisipantManual();

        }

        $("#id_mdl_additional_partisipant").modal({
            backdrop: 'static',
            keyboard: false
        });
        isAdditionalPartisipantManualOpen = false;
        return false;
    });
}

function reloadAdditionalPartisipantManual() {
    var htmlEmp = '';
    $.each(gPartisipantManual, (index, item) => {
        var s = "update";
        htmlEmp += '<tr  id="id_tr_idmanual_' + index + '" style="cursor:pointer;">';
        htmlEmp += '<td style="width: 80%;">' + item.name + '</td>';
        htmlEmp += '<td>\
            <div class="btn-group" role="group" aria-label="...">\
                <button data-item="' + index + '" \
                    onclick="clickAdditionalPartisipantManualOpen(&quot;' + s + '&quot;,' + index + ')"  \
                    type="button" class="btn bg-orange btn-sm waves-effect">\
                    <i class="material-icons" >edit</i> \
                </button>\
                <button data-item="' + index + '" onclick="removeAdditionalParticipantManual($(this))" type="button" class="btn bg-red btn-sm waves-effect">\
                    <i class="material-icons" >delete</i> \
                </button>\
            </div> \
        </td>';
        htmlEmp += '</tr>';
    });
    $('#id_list_tbl_additional_participant_manual tbody').html(htmlEmp);
}

function removeAdditionalParticipantManual(t) {
    var item = t.data('item');
    var idtr = '#id_tr_idmanual_' + item;
    var removeN = item;
    gPartisipantManual.splice(removeN, 1);
    $(idtr).remove().delay(200);
    reloadAdditionalPartisipantManual();
}

function onSubmitAdditionalParticipants() {
    $("#id_frm_additional").trigger("submit");
}

let isFormAjaxAdditionalParticipant = "";
$("#id_frm_additional").submit(function(event) {
    event.preventDefault();
    
    if (isFormAjaxAdditionalParticipant != "") {
        isFormAjaxAdditionalParticipant.abort();
    }
    
    const form = $(this);
    let data = form.serializeArray();

    let bookingId = $("#id_frm_additional_booking_id").val();
    data.push({name: "booking_id", value: bookingId});

    if (gPartisipantManual.length > 0) {
        $.each(gPartisipantManual, function (_, item) {
            // company // email // name // position
            data.push({name: "external_attendees[]", value: JSON.stringify(item)});
        });
    }

    if (gEmployeesSelected.length > 0)  {
        $.each(gEmployeesSelectedArray, function (_, item) { 
            let d = {
                id: item.id,
                nik: item.nik,
                company: item.company_name,
                email: item.email,
                name: item.name,
                position: item.department_name,
                is_vip: item.is_vip
            };

            data.push({name: "internal_attendees[]", value: JSON.stringify(d)});
        });
    }

    isFormAjaxAdditionalParticipant = $.ajax({
        type: "POST",
        dataType: "json",
        url: bs + ajax.url.post_additional_attendees,
        data: $.param(data),
        beforeSend: function()
        {
            $('#id_loader').html('<div class="linePreloader"></div>');
        },
        success: function (data) {
            $('#id_loader').html('');
            enabledAllForm();
            if (data.status == "success") {
                $("#id_mdl_additional_partisipant").modal("hide");
                reloadTable();
            } else {
                var msg = "Your session is expired, login again !!!";
                if (data.msg != undefined || data.msg != "") {
                    msg = data.msg;
                }
                showNotification('alert-danger', msg, 'top', 'center');
            }
        },
        error: errorAjax,
        complete: function(data) { }
    });
});

function isHMinus(inputDate, minus = 14) {
    const today = moment().startOf('day'); // Ambil tanggal hari ini tanpa jam
    const targetDate = moment(inputDate).startOf('day'); // Ambil tanggal input tanpa jam

    // return today.isSameOrBefore(targetDate.subtract(14, 'days'), 'day'); // Cek apakah sama dengan H-14
    return targetDate.diff(today, 'days') <= minus; // Cek apakah sama dengan H-14
}

function isHPlus(inputDate, plus = 14) {
    const today = moment().startOf('day'); // Ambil tanggal hari ini tanpa jam
    const targetDate = moment(inputDate).startOf('day'); // Ambil tanggal input tanpa jam

    return targetDate.diff(today, 'days') > plus; // Cek apakah sama dengan lebi dari H+14 atau lebih
}

function addInternalParticipantByHost(id) {
    const newHost = id.toString();

    // ----------------------------
    // (A) Jika host lama ada → hapus dari seluruh peserta
    // ----------------------------
    if (lastSelectedHost && lastSelectedHost !== newHost) {

        // 1. Remove the old host from the ID array
        gEmployeesSelected = gEmployeesSelected.filter(v => v !== lastSelectedHost);

        // 2. Remove it from the object array
        gEmployeesSelectedArray = gEmployeesSelectedArray.filter(
            x => !(x.id == lastSelectedHost || x.nik == lastSelectedHost)
        );

        // 3. Uncheck host lama dari dropdown
        let currentVals = $('#id_frm_crt_participant').val() || [];
        currentVals = currentVals.filter(v => v !== lastSelectedHost);
        $('#id_frm_crt_participant').selectpicker('val', currentVals);
        $('#id_frm_crt_participant').selectpicker('refresh');
    }

    // Simpan host baru
    lastSelectedHost = newHost;

    // ----------------------------
    // 1. Ambil selected dari dropdown internal attendees
    // ----------------------------
    let selectedVals = $('#id_frm_crt_participant').val() || [];

    // ----------------------------
    // 2. Jika host belum ada di dropdown → append option nya
    // ----------------------------
    if ($(`#id_frm_crt_participant option[value='${newHost}']`).length === 0) {

        let emp = employeeCollection.find(x => x.id == newHost || x.nik == newHost)
            || _parseOptionDataObj(newHost);

        if (emp) {
            $("#id_frm_crt_participant").append(`
                <option value="${emp.id}" data-obj="${encodeURIComponent(JSON.stringify(emp))}">
                    ${emp.name} - ${emp.department_name || ""}
                </option>
            `);
        }
    }

    // ----------------------------
    // 3. Pastikan host menjadi selected di dropdown
    // ----------------------------
    selectedVals.push(newHost);
    selectedVals = Array.from(new Set(selectedVals)); // dedupe

    $('#id_frm_crt_participant').selectpicker('val', selectedVals);
    $('#id_frm_crt_participant').selectpicker('refresh');

    // ----------------------------
    // 4. Sinkronkan gEmployeesSelected & array object
    // ----------------------------
    gEmployeesSelected = selectedVals;

    gEmployeesSelectedArray = selectedVals.map(v => {
        return (
            employeeCollection.find(x => x.id == v || x.nik == v)
            || _parseOptionDataObj(v)
        );
    }).filter(Boolean);

    // ----------------------------
    // 5. Jadikan host di paling atas
    // ----------------------------
    gEmployeesSelected = [
        newHost,
        ...gEmployeesSelected.filter(v => v !== newHost)
    ];

    gEmployeesSelectedArray = [
        gEmployeesSelectedArray.find(x => x.id == newHost || x.nik == newHost),
        ...gEmployeesSelectedArray.filter(
            x => !(x.id == newHost || x.nik == newHost)
        )
    ];

    // ----------------------------
    // 6. Update tampilan
    // ----------------------------
    reloadPartisipant();
    reloadPartisipantSelected();
}

function _parseOptionDataObj(value) {
    const optionElem = $(`#id_frm_crt_participant option[value='${value}']`);
    return JSON.parse(decodeURIComponent(optionElem.attr('data-obj')));
}
