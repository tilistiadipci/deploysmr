$('#id_crt_building_id').on('change', function(){
    console.log('s')
    var v = $('#id_crt_building_id').val();
    var html_floor = "";
    html_floor += "";
    // console.log(html_floor);
    for (var i in gFloor) {
        if(v ==  gFloor[i].building_id ){
            html_floor += "<option value=" + gFloor[i].id + ">" + gFloor[i].name + "</option>";
        }
    }
    $('#id_crt_floor_id').html(html_floor);
    select_enable();
})
$("#id_edt_building_id").on("change", function () {
  var v = $("#id_edt_building_id").val();
  //console.log(v);
  var html_floor = "";
  html_floor += "";
  // console.log(html_floor);
  for (var i in gFloor) {
    if (v == gFloor[i].building_id) {
      html_floor +=
        "<option value=" + gFloor[i].id + ">" + gFloor[i].name + "</option>";
    }
  }
  $("#id_edt_floor_id").html(html_floor);
  select_enable();
});

$('#frm_create').submit(function(e) {
    e.preventDefault();

    let roomName = $('#id_crt_name').val();

    // Cek nama ruangan di list gInitRoom
    let duplicateRoom = gInitRoom.find(function (room) {
        return room.name.toLowerCase() === roomName.toLowerCase();
    });

    if (duplicateRoom) {
        Swal.fire({
            icon: 'error',
            title: 'Room name already exists',
            text: `The room name "${roomName}" is already used by ${duplicateRoom.name}. Please choose another name.`,
            confirmButtonColor: '#d33',
            confirmButtonText: 'Close'
        });
        return; // stop submit
    }


    var form = new FormData(this);

    // Get the second form element using jQuery
    var formAdvElement = $("#frm_adv_crt")[0]; // Get the raw DOM element
    var formAdv = new FormData(formAdvElement);

    // Get the third form element using jQuery
    var formCheckinElement = $("#frm_crt_checkin")[0]; // Get the raw DOM element
    var formCheckin = new FormData(formCheckinElement);

    // Merge the `formAdv` FormData object into
    for (const [key, value] of formAdv.entries()) {
        if (key == "room_usage_detail") {
            continue
        } else {
            form.append(key, value);
        }
    }

    var room_usage_detail = []
    if (formAdv.has('room_usage_detail')) {

        // Assuming gRoomForUsageGenerate is an object
        if (gRoomForUsageGenerate && typeof gRoomForUsageGenerate === 'object') {
            for (const [key, value] of Object.entries(gRoomForUsageGenerate)) {
                room_usage_detail.push({
                    [key]: value
                });
            }
        } else {
            console.error('gRoomForUsageGenerate is not iterable or not an object:', gRoomForUsageGenerate);
        }

        form.append("room_usage_detail", room_usage_detail);
    }

    // Merge the `formCheckin` FormData object into `form`
    for (const [key, value] of formCheckin.entries()) {
        form.append(key, value);
    }

    var vF = $('#id_crt_facility_room').val();
    var collFF = [];
    for (var x in vF) {
        var i = vF[x];

        for (var m in gFacility) {
            var gFF = gFacility[m];
            if (gFF['id'] == i) {
                form.append('facility_room_name[]', gFF['name']);
                // collFF.push(gFF['name'])
                break;
            }
        }

    }
    if ($('#id_crt_type_room').val() == "merge") {
        if ($('#id_crt_merge_room').val().length <= 1) {
            swalShowNotification('alert-warning', "Please choose a merge/combine room, minimum 2 rooms", 'top', 'center');
            return;
        }
    }


    var bs = $('#id_baseurl').val();

    $.ajax({
        url: "api/Room/Create",
        type: "POST",
        dataType: "json",
        data: form,
        contentType: false,
        cache: false,
        processData: false,
        beforeSend: function() {
            $('#id_loader').html('<div class="linePreloader"></div>');
        },
        success: function(data) {
            if (data.status == "success") {
                $('#frm_create')[0].reset();

                init();
                $('#id_mdl_create').modal('hide');
                swalShowNotification('alert-success', data.msg, 'top', 'center')
            } else {
                swalShowNotification('alert-danger', data.msg, 'top', 'center')
            }
            $('#id_loader').html('');
        },
        error: errorAjax
    });
})

async function submitFrmUpdate() {
    var ressUpdate = {status:'fail',collection:[],msg :""};
    var ressUpdateAdv = {status:'fail',collection:[],msg :""};
    var ressUpdateCheckin = {status:'fail',collection:[],msg :""};
    $('#id_loader').html('<div class="linePreloader"></div>');
    loadingg('Please wait ! ', 'Loading . . . ')
    try { 
        ressUpdate = await submitFrmModuleUpdate();
    } 
    catch(error)
    { 
        console.log(error); 
    }
}

function validateRequiredUpdateFields(formSelector) {
    let isValid = true;
    let firstInvalid = null;

    $(formSelector).find("[required]").each(function () {
        let val = String($(this).val() || "").trim();
        if (!val) {
            isValid = false;

            // Ambil label atau placeholder untuk ditampilkan
            let label = getFieldLabel(this);

            Swal.fire({
                icon: 'warning',
                title: 'Required field',
                text: `${label} is required.`,
                confirmButtonColor: '#d33',
            });

            firstInvalid = this;
            return false; // stop each()
        }
    });

    if (!isValid && firstInvalid) {
        firstInvalid.focus();
    }

    return isValid;
}

function getFieldLabel(input) {
    let label = $(input).attr("placeholder");

    if (label) return label;

    let id = input.id;
    if (id) {
        let lbl = $("label[for='" + id + "']").text().trim();
        if (lbl) return lbl;
    }

    let name = input.name;

    if (name) {
        // Hilangkan [] di belakang
        name = name.replace(/\[\]$/, "");

        // Ganti underscore dengan spasi
        name = name.replace(/_/g, " ");

        // Capitalize setiap kata
        name = name.replace(/\b\w/g, (c) => c.toUpperCase());

        return name;
    }

    return "This field";
}

function submitFrmModuleUpdate() {

    // Cek required di semua form
    // if (!validateRequiredUpdateFields("#frm_update")) return;
    // if (!validateRequiredUpdateFields("#frm_adv_update")) return;
    // if (!validateRequiredUpdateFields("#frm_adv_checkin_update")) return;

    let fields = [
        { id: '#id_edt_name', label: 'Name' },
        { id: '#id_edt_facility_room', label: 'Facility' },
        { id: '#id_edt_description', label: 'Description' },
        { id: '#id_edt_building_id', label: 'Building' },
        { id: '#id_edt_floor_id', label: 'Floor' },
        { id: '#id_edt_type_room', label: 'Type Room' },
        { id: '#id_edt_kind_room', label: 'Kind Room' },
        { id: '#id_edt_capacity', label: 'Capacity' },
        { id: '#id_edt_workday', label: 'Work Day' },
        { id: '#id_edt_location', label: 'Location' },
        { id: '#id_edt_work_start', label: 'Work Start' },
        { id: '#id_edt_work_end', label: 'Work End' },
        { id: '#id_edt_is_disabled', label: 'Status' },
        { id: '#id_edt_google_map', label: 'Google Map' },
    ];
    
    let validation = validateRequiredFields(fields);
    console.log(validation);
    
    attachLiveValidation(fields);
    swal.close();
    if (!validation) return;

    let id = $('#id_edt_id').val();
    let newName = $('#id_edt_name').val().trim();
    let duplicateRoom = gInitRoom.find(function (room) {
        return room.name.toLowerCase() === newName.toLowerCase() && room.id != id;
    });

    if (duplicateRoom) {
        Swal.fire({
            icon: 'error',
            title: 'Room name already exists',
            text: `The room name "${newName}" is already used by ${duplicateRoom.name}. Please choose another name.`,
        });
        return;
    }

    var bs = $('#id_baseurl').val();
    var form = new FormData($('#frm_update')[0]);

    // Facility room
    var vF = $('#id_edt_facility_room').val();
    for (var x in vF) {
        var i = vF[x];
        for (var m in gFacility) {
            var gFF = gFacility[m];
            if (gFF.id == i) {
                form.append('facility_room_name[]', gFF.name);
                break;
            }
        }
    }

    // Merge/Combine room validation
    if ($('#id_edt_type_room').val() == "merge") {
        if ($('#id_edt_merge_room').val().length <= 1) {
            swalShowNotification('alert-warning', "Please choose a merge/combine room, minimum 2 rooms", 'top', 'center');
            return;
        }
    }

    // Form 2
    var formAdvElement = $("#frm_adv_update")[0];
    var formAdv = new FormData(formAdvElement);

    var room_usage_detail = [];

    for (const [key, value] of formAdv.entries()) {
        if (key === "room_usage_detail") {
            if (room_usage_detail.length === 0) {
                form.append("room_usage_detail", JSON.stringify(gRoomForUsageGenerate));
                room_usage_detail = gRoomForUsageGenerate;
            }
            continue;
        }
        form.append(key, value);
    }

    // Form 3
    var formCheckinElement = $("#frm_adv_checkin_update")[0];
    var formCheckin = new FormData(formCheckinElement);

    for (const [key, value] of formCheckin.entries()) {
        form.append(key, value);
    }

    // AJAX Submit
    return $.ajax({
        url: "api/Room/UpdateRoom/" + id,
        type: "PUT",
        dataType: "json",
        contentType: false,
        cache: false,
        processData: false,
        data: form,
        success: function (data) {
            if (data.status === "success") {
                $('#frm_update')[0].reset();
                $('#id_mdl_update').modal('hide');
                init();
                swalShowNotification('alert-success', data.msg, 'top', 'center');
            } else {
                swalShowNotification('alert-danger', data.msg, 'top', 'center');
            }
        },
        error: errorAjax
    });
}



function submitFrmModuleUpdateAdv() {
    $('#frm_adv_update').submit();
    var id = $('#id_edt_id').val()
    var bs = $('#id_baseurl').val();
    var form = new FormData($('#frm_adv_update')[0]);
    form.append("room_usage_detail", JSON.stringify(gRoomForUsageGenerate))
    
    return $.ajax({
        url: bs + "room/post/update-adv/" + id,
        type: "POST",
        dataType: "json",
        contentType: false,
        cache: false,
        processData: false,
        data: form,
        beforeSend: function() {},
        success: function(data) {},
        error: errorAjax
    })
}
function submitFrmModuleUpdateAdvCheckin() {
    $('#frm_adv_checkin_update').submit();
    var id = $('#id_edt_id').val()
    var bs = $('#id_baseurl').val();
    var form = new FormData($('#frm_adv_checkin_update')[0]);
    return $.ajax({
        url: bs + "room/post/update-adv-checkin/" + id,
        type: "POST",
        dataType: "json",
        contentType: false,
        cache: false,
        processData: false,
        data: form,
        beforeSend: function() {},
        success: function(data) {},
        error: errorAjax
    })
}
$('#frm_update').submit(function(e) {
    e.preventDefault();
});

$('#frm_adv_update').submit(function(e) {
    e.preventDefault();
});

$('#frm_adv_checkin_update').submit(function(e) {
    e.preventDefault();
});

$('#frm_integration').submit(function(e) {
    e.preventDefault();
    Swal.fire({
        title: 'Are you sure you want save it?',
        text: "",
        type: "warning",
        showCancelButton: true,
        confirmButtonColor: '#3085d6',
        cancelButtonColor: '#d33',
        confirmButtonText: 'Save !',
        cancelButtonText: 'Cancel !',
        reverseButtons: true
    }).then((result) => {
        if (result.value) {
            submitIntegration();
        } else {

        }
    });

    // gFacility = data.collection
})

$("#id_crt_kind_room").on('change', function() {
    const t = $(this);
    showHideApprovalConfig(t.val(), "crt");
});

$("#id_edt_kind_room").on('change', function() {
    const t = $(this);
    showHideApprovalConfig(t.val(), "edt");
});

function showHideApprovalConfig(value="", type="crt") {
    let parent = $(`#id_${type}_adv_is_enable_approval`).parents("div.row.clearfix")[0];
    if (!parent) return;

    if ($(parent).attr("data-approval-enabled") === "false" || value == "noroom") {
        $(`#id_${type}_adv_is_enable_approval`).prop("checked", false).trigger("change");
        $(`#id_${type}_adv_config_approval_user`).val("").trigger("change");
        $(`#id_${type}_adv_config_approval_user`).selectpicker("refresh");
        $(parent).hide();
    } else {
        $(parent).show();
    }
}