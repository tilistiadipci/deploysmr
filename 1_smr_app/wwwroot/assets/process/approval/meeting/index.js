const bs = $("#id_baseurl").val();
let localtimezone = moment.tz.guess();
let gRoom = [];
let globalStatusInvoice = [];
let tblApproval;

$(function () {
    initRangeDate();
    initMasterData();
});

$("#id_search").on("click", function () {
    reloadTable();
});

async function initMasterData() {
    try {
        await fetchRoom();
    } finally {
        // load table
        initTable();
    }
}

async function fetchRoom() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_rooms
        });

        if (data.status == "success")
        {
            gRoom =  data.collection;

            initFilterRoom();
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

function initFilterRoom() {
    $(`#id_room_search`).empty();
    
    $(`#id_room_search`).append(`<option value="">All Room</option>`);

    $.each(gRoom, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.radid);
        
        $(`#id_room_search`).append(opt);
        selectEnable();
    });
}

function initTable() {
    let columns = [
        {
            data:"no", 
            name:"no", 
            searchable: false, 
            orderable: false,
            className: "left",
            width: "5%",
        },
        {
            data:"booking_id", 
            name:"booking_id", 
            searchable:false, 
            orderable:false,
            className: "left"
        },
        {data:"meeting_time", name:"meeting_time", searchable:false, orderable:false, render: function(_, _, item) {
            return `${item.booking_date} ${item.time}`;
        }},
        {data:"pic", name:"pic", searchable:false, orderable:false, render: function(_, _, item) {
            if (item.pic != item.created_by) {
                return `${item.pic} <br> <small><b>(Created by ${item.created_by})</b></small>`;
            }
            return item.pic ?? "";
        }},
        {data:"meeting", name:"meeting", searchable:false, orderable:false, render: function(_, _, item) {
            let status = "";
            let momentEnd = moment(item.server_end);
            let momentStart = moment(item.server_start);
            let extendTime = item.extended_duration -0;
            let diffMomentEnd = momentEnd.add(extendTime, 'minutes');
            
            if (item.is_approve == 1) {
                if (moment().unix() > momentEnd.unix()) {
                    status = "<i style='color:red;'>Meeting Expired</i>"
                } else if (
                    moment().unix() <= momentEnd.unix() &&
                    moment().unix() >= momentStart.unix()
                ) {
                    status = "<i style='color:light-green;'>Meeting in progress</i>"; // meeting dimulai
                } 
                else if (
                    momentStart.diff(moment(), 'minutes') <= 0
                ) {
                    status = "<i style='color:blue;'>Ongoing</i>"; // antrian
                }
                else if (
                    // moment().unix() <= moment(item.date + " " + item.start).unix()
                    moment().unix() <= moment(item.start).unix()
                ) {
                    status = "<i style='color:blue;'>Meeting queue</i>"; // antrian
                }
                else if (
                    moment().diff(diffMomentEnd) >= 0
                ) {
                    status = "<i style='color:light-green;'>Meeting Expired</i>";
                }
            } else {
                if (moment().unix() > momentEnd.unix()) {
                    status = "<i style='color:red;'>Meeting Expired</i>"
                } else if (
                    moment().diff(diffMomentEnd) >= 0
                ) {
                    status = "<i style='color:light-green;'>Meeting Expired</i>";
                } else  {
                    // status = "<i style='color:blue;'>Meeting Awaiting Approval</i>"; // antrian
                    status = "<i style='color:blue;'>Pending</i>"; // antrian
                }
            }
            
            if ((item.is_alive-0)  == 0) {
                status = "<i style='color:light-green;'>Pending</i>"; // antrian
            }

            if (item.is_approve == 2) {
                status = "<i style='color:red;'>Meeting Rejected</i>"; // antrian
            }

            if (item.is_canceled == 1) {
                status = `<i style='color:red; cursor:pointer;'>Meeting Canceled</i>`; // antrian
            }

            if (item.is_canceled == 1 && item.is_approve == 2) {
                status = `<i style='color:red; cursor:pointer;'>Meeting Rejected</i>`; // antrian
            }

            if (item.is_expired == 1 || item.end_early_meeting == 1) {
                var color = item.end_early_meeting == 1 ? "light-green" : "red";
                status = `<i style='color:${color};'>Meeting Expired</i>`; // antrian
            }
            return `${item.room_name} - ${item.title} <br> (${status})`;
        }},
        {data:"user_approval", name:"user_approval", searchable:false, orderable:false, render: function(_, _, item) {
            return item.user_approval ?? "";
        }},
        {data:"status", name:"status", searchable:false, orderable:false, render: function(_, _, item) {
            let status = "";

            let bookingTz = item.timezone == "SE Asia Standard Time" ? "Asia/Jakarta" : item.timezone;
            let momentEnd = changeTimeIntoTimezone(item.server_end, bookingTz);
            let extendTime = item.extended_duration -0;
            let diffMomentEnd = momentEnd.add(extendTime, 'minutes');
            
            switch (item.is_approve) {
                case 0:
                    status = "Pending"
                    break;

                case 1:
                    status = "Approved"
                    break;

                case 2:
                    status = "Rejected"
                    break;
            }
            
            if ((moment().unix() > momentEnd.unix() || moment().diff(diffMomentEnd) >= 0) && item.is_approve == 0) {
                status = "Expired";
            }

            if (item.is_canceled == 1) {
                status = "Canceled";
            }

            if (item.is_canceled == 1 && item.is_approve == 2) {
                status = "Rejected";
            }
            
            return status;
        }},
        {data:"action", name:"action", searchable:false, orderable:false, render: function(_, _, item) {
            let bookingTz = item.timezone == "SE Asia Standard Time" ? "Asia/Jakarta" : item.timezone;
            let momentEnd = changeTimeIntoTimezone(item.server_end, bookingTz);
            let extendTime = item.extended_duration -0;
            let diffMomentEnd = momentEnd.add(extendTime, 'minutes');

            if (item.is_approve != 0 || (moment().unix() > momentEnd.unix() || moment().diff(diffMomentEnd) >= 0) || item.is_canceled == 1) {
                return ``;
            }
            return `
                <button type="button" class="btn btn-info waves-effect" onclick="processToAccept($(this))">Accept</button>
                <button type="button" class="btn btn-danger waves-effect" onclick="processToReject($(this))">Reject</button>
            `;
        }},
    ];

    tblApproval = $("#id_tbl").DataTable({
        searching: false,
        bLengthChange: false,
        bInfo: true,
        ordering: false,
        columns: columns,
        // "order": [[ 0, 'asc' ]],
        ajax: {
            url: bs + ajax.url.get_booking_approval_datatables,
            contentType: 'application/json',
            beforeSend: function() {
                if (typeof tblApproval != "undefined" && tblApproval.hasOwnProperty('settings') && tblApproval.settings()[0].jqXHR != null) {
                    tblApproval.settings()[0].jqXHR.abort();
                }
            },
            data: function (param) {
                delete param.columns;
                
                let daterange = $("#id_daterange_search").val();
                let start = daterange.split(" - ")[0];
                let end = daterange.split(" - ")[1];
                let startDate = moment(start.trim()).format('YYYY-MM-DD');
                let endDate = moment(end.trim()).format('YYYY-MM-DD');

                param.start_date = startDate;
                param.end_date = endDate;
                param.room_id = $("#id_room_search").val();
            },
            dataSrc: function (json) {
                // Map properties to the expected structure
                json.draw = json.collection.draw;
                json.recordsFiltered = json.collection.recordsFiltered;
                json.recordsTotal = json.collection.recordsTotal;

                // $("#id_count_total_meeting").text(json.collection.recordsTotal);

                return json.collection.data;
            } 
        },
        processing: true,
        serverSide: true,
        createdRow: function( row, item, index ) {
            $(row).attr('id', `approval-${index}`);
            $(row).data("approvalData", item);
            $(row).find("td:eq(0)").addClass("text-center");
            $(row).find("td:eq(1)").addClass("text-center");
        },
        drawCallback: function (settings) {
            // console.log("--------drawCallback--------");
            // console.log(settings);
        },
    });
}

function reloadTable() {
    if (typeof tblApproval != "undefined") {
        tblApproval.ajax.reload();
    }
};

function initRangeDate() {
    $(`.input-group #id_daterange_search`).daterangepicker({
        "showDropdowns": true,
        "showWeekNumbers": true,
        "showISOWeekNumbers": true,
        "opens": "center",
        "minDate": moment(),
        "startDate": moment().format('MM/DD/YYYY'),
        "endDate": moment().format('MM/DD/YYYY'),
        "alwaysShowCalendars": true,
    }, function(start, end, label) {
        // initRoom(start.format('YYYY-MM-DD'), end.format('YYYY-MM-DD'))
    });
}

function selectEnable() {
    $('select').selectpicker("refresh");
    $('select').selectpicker("initialize");
}

function errorAjax(xhr, ajaxOptions, thrownError){
    $('#id_loader').html('');
    if(ajaxOptions == "parsererror"){
        var msg = "Status Code 500, Error Server bad parsing";
        showNotification('alert-danger', msg,'bottom','left')
    }else{
        var msg ="Status Code "+ xhr.status + " Please check your connection !!!";
        showNotification('alert-danger', msg,'bottom','left')
    }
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

function processToAccept(t) {
    let row = t.parents("tr");
    let data = row.data("approvalData");

    // training room pakai modal
    if (data.booking_type === "trainingroom") {
        $('#id_approve_title').text(data.title);
        $('#id_approve_booking_id').val(data.booking_id);
        $('#id_approve_recurring_id').val(data.recurring_id);

        $('#id_mdl_approve').modal('show');

        // tombol approve one
        $('#btn_approve_one').off('click').on('click', function () {
            submitMeetingApproval(data, 1, 0);
        });

        // tombol approve all
        $('#btn_approve_multi').off('click').on('click', function () {
            submitMeetingApproval(data, 1, 1);
        });

    } else {
        Swal.fire({
            title: 'Are you sure you want to accept Meeting ' + data.title + '?',
            icon: "question",
            showCancelButton: true,
            confirmButtonColor: '#3085d6',
            cancelButtonColor: '#d33',
            confirmButtonText: 'Accept Meeting!',
            cancelButtonText: 'Close!',
            reverseButtons: true
        }).then((result) => {
            if (result.value) {
                submitMeetingApproval(data, 1, 0);
            }
        });
    }
}

function processToReject(t) {
    let row = t.parents("tr");
    let data = row.data("approvalData");

    // training room pakai modal
    if (data.booking_type === "trainingroom") {
        $('#id_reject_title').text(data.title);
        $('#id_reject_booking_id').val(data.booking_id);
        $('#id_reject_recurring_id').val(data.recurring_id);
        $('#id_mdl_reject').modal('show');

        // tombol reject one
        $('#btn_reject_one').off('click').on('click', function () {
            submitMeetingApproval(data, 2, 0);
        });

        // tombol reject all
        $('#btn_reject_multi').off('click').on('click', function () {
            submitMeetingApproval(data, 2, 1);
        });

    } else {
        // selain trainingroom
        Swal.fire({
            title: 'Are you sure want reject ' + data.title + ' of meeting?',
            text: "You will reject the booking data " + data.title + "!",
            icon: "warning",
            showCancelButton: true,
            confirmButtonColor: '#3085d6',
            cancelButtonColor: '#d33',
            confirmButtonText: 'Reject Meeting!',
            cancelButtonText: 'Close!',
            reverseButtons: true
        }).then((result) => {
            if (result.value) {
                submitMeetingApproval(data, 2, 0);
            }
        });
    }
}

// submit approval/reject
function submitMeetingApproval(data, approval = 1, multiple = 0) {
    var bs = $('#id_baseurl').val();
    var form = new FormData();
    form.append('booking_id', data.booking_id);
    form.append('approval', approval);
    form.append('multiple', multiple);
    if (data.recurring_id) form.append('recurring_id', data.recurring_id);

    // close modal
    $('#id_mdl_approve').modal('hide');
    $('#id_mdl_reject').modal('hide');

    $.ajax({
        url: bs + ajax.url.post_process_meeting_approval,
        type: "POST",
        data: form,
        processData: false,
        contentType: false,
        dataType: "json",
        beforeSend: function () {
            $('#id_loader').html('<div class="linePreloader"></div>');
            Swal.fire({
                title: 'Please Wait!',
                html: approval === 1 ? 'Processing meeting approval...' : 'Processing meeting rejection...',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            });
        },
        success: function (response) {
            Swal.close();
            $('#id_loader').html('');
            if (response.status === "success") {
                let text = approval === 1 ? "accepted" : "rejected";
                showNotification('alert-success', "Successfully " + text + " " + response.title, 'top', 'center');
                reloadTable();
            } else {
                showNotification('alert-danger', "Failed to process " + response.title, 'bottom', 'left');
            }
        },
        complete: function () {
            $('#id_loader').html('');
        },
        error: errorAjax,
    });
}
