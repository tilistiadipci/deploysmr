const bs = $("#id_baseurl").val();
const bsApp = $("#id_appurl").val();
let localtimezone = moment.tz.guess();
let gPantryPackage = [];
let globalStatusInvoice = [];
let gHeadEmployees = [];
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
        await fetchPantryPackages();
        await fetchHeadEmployees();
    } finally {
        // load table
        initTable();
    }
}

async function fetchPantryPackages() {
    try {
        var data = await $.ajax({
            type: "Get",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_pantry_packages
        });

        if (data.status == "success")
        {
            gPantryPackage =  data.collection;
            
            initFilterPantryPackages();
        } else {
            var msg = "Your session is expired, login again !!!";
            showNotification('alert-danger', msg, 'top', 'center');
        }
    } catch (err) {
        // console.log(err);
        errorAjax;
    }
}

let lastHeadKeyword = "";

// FETCH HEAD EMPLOYEES (LIMITED LOAD)
async function fetchHeadEmployees() {
    try {
        var data = await $.ajax({
            type: "GET",
            contentType: "application/json; charset=utf-8",
            dataType: "json",
            url: bs + ajax.url.get_head_employees + `?isLimit=true`
        });

        if (data.status === "success") {

            gHeadEmployees = data.collection.map(v => ({
                id: v.id,
                name: v.name
            }));

            initFilterHeadEmployees();

        } else {
            showNotification('alert-danger', "Your session is expired!", 'top', 'center');
        }

    } catch (err) {
        errorAjax;
    }
}


// INIT HEAD EMPLOYEE DROPDOWN
function initFilterHeadEmployees() {
    const select = $("#id_head_search");

    select.empty();
    select.append(`<option value="">All Head Employee</option>`);

    gHeadEmployees.forEach(item => {
        select.append(`
            <option value="${item.id}">${item.name}</option>
        `);
    });

    selectEnable();
}


// SEARCH HEAD EMPLOYEE (WITHOUT LIMIT, MIN 3 CHAR)
function searchHeadEmployeeAjax(keyword) {

    if (keyword.length < 3) return;   // minimal 3 karakter

    lastHeadKeyword = keyword;

    $.ajax({
        url: bs + ajax.url.get_head_employees + `?query=${encodeURIComponent(keyword)}&isLimit=true`,
        type: "GET",
        dataType: "json",
        success: function (resp) {

            if (resp.status !== "success") return;

            const results = resp.collection || [];
            const select = $("#id_head_search");

            // simpan value sebelumnya
            const currentValue = select.val();

            // hapus semua opsi kecuali "All Head Employee"
            select.find("option:not([value=''])").remove();

            // masukkan hasil search baru
            results.forEach(x => {
                select.append(`
                    <option value="${x.id}">${x.name}</option>
                `);
            });

            // restore value
            select.val(currentValue);

            selectEnable();
        }
    });
}


// LIVE SEARCH EVENT
$(document).on("keyup", ".bs-searchbox input", function () {
    let keyword = $(this).val().trim().toLowerCase();
    if (keyword.length < 3) return;

    let selectEl = $(this).closest('.bootstrap-select').find('select');
    if (selectEl.length === 0) return;

    let selectId = "#" + selectEl.attr("id");
    console.log("selectId:", selectId);

    if (keyword !== lastHeadKeyword) {
        lastHeadKeyword = keyword;
        searchHeadEmployeeAjax(keyword, selectId);
    }
});

function initFilterPantryPackages() {
    $(`#id_package_search`).empty();
    
    $(`#id_package_search`).append(`<option value="">All Package</option>`);

    $.each(gPantryPackage, function (_, item) { 
        let opt = document.createElement("option");

        $(opt).text(`${item.name}`);
        $(opt).val(item.id);
        
        $(`#id_package_search`).append(opt);
        selectEnable();
    });
}

function isExpired(item) {
    return moment().unix() > moment(item.order_datetime).unix();
}

function initTable() {
    let columns = [
        {data:"no", name:"no", searchable:false, orderable:false},
        {
            data:"order_id", 
            name:"order_id", 
            searchable:false, 
            orderable:false, 
            className: "left",
            render: function(_, _, item) {
            return `
                <a data-toggle="tooltip" data-placement="top" title="Order Id" data-html="true" onclick="openDetail($(this))" style="cursor:pointer;font-size:16px;font-weight:bold;">
                    ${item.id}
                </a>
            `;
        }},
        {data:"order_datetime", name:"order_datetime", searchable:false, orderable:false, render: function(_, _, item) {
            return moment(item.order_datetime).format("DD MMM YYYY <br> hh:mm A");
        }},
        {data:"updated_by", name:"updated_by", searchable:false, orderable:false, render: function(_, _, item) {
            let createdOrder = moment(item.created_at).format("DD MMM YYYY hh:mm A");
            let orderBy = item.updated_by || "";
            return `
                ${orderBy}
                <br>
                <small><b>(${createdOrder})</b></small>
            `;
        }},
        {data:"meeting", name:"meeting", searchable:false, orderable:false, render: function(_, _, item) {
            let date = `${moment(item.booking_date).format("DD MMM YYYY")} ${moment(item.booking_start).format("HH:mm")} - ${moment(item.booking_end).format("HH:mm")}`;
            return `
                ${item.booking_room_name} - ${item.booking_title}
                <br>
                <small><b>(${date})</b></small>
            `;
        }},
        {
            data:"approved_head_by",
            name:"approved_head_by",
            searchable:false,
            orderable:false,
            render: function(_, _, item) {

                // JIKA EXPIRED → LANGSUNG TAMPILKAN TEKS SAJA
                if (isExpired(item)) {
                    return item.approved_head_by ?? "";
                }

                const isNeedHeadApproval = 
                    item.booking_is_approve == 1 &&
                    item.order_st == 0 &&
                    item.approval_head == 0 &&
                    item.head_employee_id == app.auth.nik;

                if (isNeedHeadApproval) {
                    return `
                        <button type="button" class="btn btn-info waves-effect" onclick="processToAcceptHead($(this))">Accept</button>
                        <button type="button" class="btn btn-danger waves-effect" onclick="processToRejectHead($(this))">Reject</button>
                    `;
                }

                return item.approved_head_by ?? "";
            }
        }
,
        {data:"approved_by", name:"approved_by", searchable:false, orderable:false, render: function(_, _, item) {
            let reviewer = "";
            if (item.booking_is_approve == 1 && item.order_st == 1) {
                reviewer = item.approved_by != "" ? item.approved_by : "Admin";
            } else if ((item.booking_is_approve == 2 || item.booking_is_approve == 1) && item.order_st == 5) {
                reviewer = item.rejected_by != "" ? item.rejected_by : "Admin";
            } else  if (item.order_st == 4 || item.booking_is_canceled == 1) {
                reviewer = item.canceled_by != "" ? item.canceled_by : "Admin";
            }
            return reviewer;
        }},
        {
            data:"status",
            name:"status",
            searchable:false,
            orderable:false,
            render: function(_, _, item) {

                // RULE PALING ATAS: JIKA EXPIRED
                if (isExpired(item)) {
                    return "Order Expired";
                }

                if (item.order_st == 4 || item.booking_is_canceled == 1) {
                    return "Canceled";
                }

                if (item.booking_is_approve == 0 || (item.booking_is_approve == 1 && item.order_st == 0)) {
                    if (item.approval_head == 1) {
                        return item.booking_is_approve == 0 
                            ? "Pending (Waiting Approval Meeting)" 
                            : "Pending";
                    }
                    // perubahan kalau mau accept by admin/SO
                    // if (app.auth.level == 2) {
                        return "Pending (Waiting Approval Head)";
                    // }
                }

                if (item.booking_is_approve == 1 && item.order_st == 1) {
                    return "Approved";
                }

                if ((item.booking_is_approve == 2 || item.booking_is_approve == 1) && item.order_st == 5) {
                    return "Rejected";
                }

                return "-";
            }
        },
        {
            data:"action",
            name:"action",
            searchable:false,
            orderable:false,
            render: function(_, _, item) {

                // EXPIRED → JANGAN TAMPILKAN TOMBOL
                if (isExpired(item)) {
                    return "";
                }

                let btn = ``;

                if (item.approval_head == 1 && app.auth.level != "2") {

                    if (item.booking_is_approve == 1 && item.order_st == 0) {
                        btn = `
                            <button type="button" class="btn btn-info waves-effect" onclick="processToAccept($(this))">Accept</button>
                            <button type="button" class="btn btn-danger waves-effect" onclick="processToReject($(this))">Reject</button>
                        `;
                    } else if (item.booking_is_approve == 1 && item.order_st == 1) {
                        btn = `
                            <a href="${bsApp}approval-order/print-memo?pid=${item.id}" target="_blank" class="btn btn-success waves-effect">
                                Print Memo
                            </a>
                        `;
                    }
                } 
                // perubahan kalau mau accept by admin/SO
                // else if (app.auth.level == "1" || app.auth.level == "6") {
                //     if ( item.order_st == 0)
                //     {
                //         btn = `
                //             <button type="button" class="btn btn-info waves-effect" onclick="processToAccept($(this))">Accept</button>
                //             <button type="button" class="btn btn-danger waves-effect" onclick="processToReject($(this))">Reject</button>
                //         `;
                //     }
                //     else if (item.order_st == 1) {
                //         btn = `
                //             <a href="${bsApp}approval-order/print-memo?pid=${item.id}" target="_blank" class="btn btn-success waves-effect">
                //                 Print Memo
                //             </a>
                //         `;
                //     }
                // }

                return btn;
            }
        }
,
    ];

    tblApproval = $("#id_tbl").DataTable({
        searching: false,
        bLengthChange: false,
        bInfo: true,
        ordering: false,
        columns: columns,
        // "order": [[ 0, 'asc' ]],
        ajax: {
            url: bs + ajax.url.get_pantrytransaksi_approval_datatables,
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
                param.package_id = $("#id_package_search").val();
                param.head_employee_id = $("#id_head_search").val();
            },
            dataSrc: function (json) {
                // Map properties to the expected structure
                json.draw = json.collection.draw;
                json.recordsFiltered = json.collection.recordsFiltered;
                json.recordsTotal = json.collection.recordsTotal;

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
        "minDate": moment().subtract(29, 'days').format('MM/DD/YYYY'),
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
    
    Swal.fire({
        title: 'Are you sure you want to accept order ' + data.id + '?',
        type: "question",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Accept Order !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            Swal.fire({
                title: 'Add Note (Optional)',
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
            }).then((result) => {
                if (result.value !== undefined) {
                    var bs = $('#id_baseurl').val();
                    var form = new FormData();
                    form.append('id', data.id);
                    form.append('approval', 1);
                    form.append('note', result.value);
                    $.ajax({
                        // url: bs + "booking/post/cancelbook",
                        url: bs + ajax.url.post_process_order_approval,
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
                                showNotification('alert-success', "Succes accept " + data.id, 'top', 'center')
                                reloadTable();
                            } else {
                                let msg = data.msg ?? "Accept order is failed!!!";
                                showNotification('alert-danger', msg, 'bottom', 'left')
                            }
                        },
                        complete: function() {
                            $('#id_loader').html('');
                        },
                        error: errorAjax,
                    });
                }
            });
            
        }
    });
}

function processToReject(t) {
    let row = t.parents("tr");
    let data = row.data("approvalData");
    
    Swal.fire({
        title: 'Are you sure want reject order ' + data.id + '?',
        text: "You will reject the data order " + data.id + " !",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Reject Order !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            Swal.fire({
                title: 'Reason for Rejection',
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
                        return Swal.showValidationMessage(`Reason for Rejection is required`);
                    }
                }
            }).then((result) => {
                if (result.value !== undefined) {
                    var form = new FormData();
                    form.append('id', data.id);
                    form.append('approval', 2);
                    form.append('note', result.value);
                    var bs = $('#id_baseurl').val();
                    $.ajax({
                        // url: bs + "booking/post/cancelbook",
                        url: bs + ajax.url.post_process_order_approval,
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
                                showNotification('alert-success', "Succes reject " + data.id, 'top', 'center')
                                reloadTable();
                            } else {
                                let msg = data.msg ?? "Reject order is failed!!!";
                                showNotification('alert-danger', msg, 'bottom', 'left')
                            }
                        },
                        complete: function() {
                            $('#id_loader').html('');
                        },
                        error: errorAjax,
                    });
                }
            });
        }
    });
}

function processToAcceptHead(t) {
    let row = t.parents("tr");
    let data = row.data("approvalData");
    
    Swal.fire({
        title: 'Are you sure you want to accept order ' + data.id + '?',
        type: "question",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Accept Order !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            var bs = $('#id_baseurl').val();
            var form = new FormData();
            form.append('id', data.id);
            form.append('approval', 1);
            $.ajax({
                // url: bs + "booking/post/cancelbook",
                url: bs + ajax.url.post_process_order_approval_head,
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
                        showNotification('alert-success', "Succes accept " + data.id, 'top', 'center')
                        reloadTable();
                    } else {
                        let msg = data.msg ?? "Accept order is failed!!!";
                        showNotification('alert-danger', msg, 'bottom', 'left')
                    }
                },
                complete: function() {
                    $('#id_loader').html('');
                },
                error: errorAjax,
            });
        }
    });
}

function processToRejectHead(t) {
    let row = t.parents("tr");
    let data = row.data("approvalData");
    
    Swal.fire({
        title: 'Are you sure want reject order ' + data.id + '?',
        text: "You will reject the data order " + data.id + " !",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Reject Order !',
        cancelButtonText: 'Close !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            Swal.fire({
                title: 'Reason for Rejection',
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
                        return Swal.showValidationMessage(`Reason for Rejection is required`);
                    }
                }
            }).then((result) => {
                if (result.value !== undefined) {
                    var form = new FormData();
                    form.append('id', data.id);
                    form.append('approval', 2);
                    form.append('note', result.value);
                    var bs = $('#id_baseurl').val();
                    $.ajax({
                        // url: bs + "booking/post/cancelbook",
                        url: bs + ajax.url.post_process_order_approval_head,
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
                                showNotification('alert-success', "Succes reject " + data.id, 'top', 'center')
                                reloadTable();
                            } else {
                                let msg = data.msg ?? "Reject order is failed!!!";
                                showNotification('alert-danger', msg, 'bottom', 'left')
                            }
                        },
                        complete: function() {
                            $('#id_loader').html('');
                        },
                        error: errorAjax,
                    });
                }
            });
        }
    });
}

function openDetail(t) {
    let row = t.parents("tr");
    let item = row.data("approvalData");
    $.ajax({
        url: bs + ajax.url.get_order_detail + "/" + item.id,
        dataType: "json",
        type: "GET",
        // data: form,
        // processData: false,
        // contentType: false,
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
            if (data.status === "success") {
                showOrderModal(data.collection);
            } else {
                showNotification("alert-danger", "Get data failed!!!", "bottom", "left");
            }
        },
        complete: function() {
            $('#id_loader').html('');
        },
        error: errorAjax,
    });
}