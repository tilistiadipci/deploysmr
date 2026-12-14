var chartTransaction;
var chartTopRoom;
var g = {
    name : "sss",
    num : "1"
}
 
var x = new moment()
var y = new moment('2020-01-30 12:00:00')
var duration = moment.duration(x.diff(y)).as('minutes');
 
var nn = [1,2,3,4,5];
$(function () {
    getMorrisLineTransaction();
    intrTime();
    getTodayYears();
    enable_datetimepicker()
    // ====================
    getChartTransaction();
    getChartTopRoom();
    getTableOngoing();
    if (ajax.pantry_enabled) {
        getTablePantry();
    }
});
function initTable(selector){
    selector.DataTable();
}
function clearTable(selector){
    selector.DataTable().destroy();
}
function intrTime(){
    setInterval(
            function(){
                var tm = moment().format('hh:mm A');
                $('#time1').html(tm);
            },
        );
}

function enable_datetimepicker(){
    $('#id_datepicker_transaction').datepicker({
        startView: 2, // years only
        format: "yyyy",
        todayHighlight: true,
        minViewMode : 2,
        minViewMode :2,
    }).on('changeYear', function(e) {
        var tm =  moment(e.date).format('YYYY');
        $( "#id_select_years_transaction" ).parent().parent().removeClass("open");
        $('#id_select_years_transaction').html(tm)
        getChartTransaction(tm);
        // `e` here contains the extra attributes
    });
    $('#id_datepicker_top_room').datepicker({
        startView: 2, // years only
        format: "yyyy",
        todayHighlight: true,
        minViewMode : 2,
        minViewMode :2,
    }).on('changeYear', function(e) {
        var tm =  moment(e.date).format('YYYY');
        $( "#id_select_years_top_room" ).parent().parent().removeClass("open");
        $('#id_select_years_top_room').html(tm)
        getChartTopRoom(tm);
        // `e` here contains the extra attributes
    });
    $('.input-group #daterangepicker').daterangepicker({
        "showWeekNumbers": true,
        "showISOWeekNumbers": true,
        "opens": "center",
        "drops": "up",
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
      getTableOngoing(start.format('YYYY-MM-DD'),end.format('YYYY-MM-DD'))
      // console.log('New date range selected: ' + start.format('YYYY-MM-DD') + ' to ' + end.format('YYYY-MM-DD') + ' (predefined range: ' + label + ')');
    });

    if (!ajax.pantry_enabled) return;

    $('.input-group #daterangepicker1').daterangepicker({
        "showWeekNumbers": true,
        "showISOWeekNumbers": true,
        "opens": "center",
        "drops": "up",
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
      getTablePantry(start.format('YYYY-MM-DD'),end.format('YYYY-MM-DD'))
      // console.log('New date range selected: ' + start.format('YYYY-MM-DD') + ' to ' + end.format('YYYY-MM-DD') + ' (predefined range: ' + label + ')');
    });
}
function getChartTransaction(year = ""){
    var bs = $('#id_baseurl').val();
    if(year == ""){
        year = moment().format('YYYY');
    }
    $.ajax({
        // url : bs+"dashboard/get/chart/booking/"+year,
        url : bs + ajax.url.get_booking_charts + `/${year}`,
        type : "GET",
        dataType: "json",
        beforeSend: function(){
        },
        success:function(data){
            if(data.status == "success"){
                getMorrisLineTransaction(data.collection)
            }else{

            }
        },
        error: errorAjax
    })
}
function getChartTopRoom(year = ""){
    var bs = $('#id_baseurl').val();
    if(year == ""){
        year = moment().format('YYYY');
    }
    $.ajax({
        // url : bs+"dashboard/get/chart/top-room/"+year,
        url : bs + ajax.url.get_room_top_charts + `/${year}`,
        type : "GET",
        dataType: "json",
        beforeSend: function(){
        },
        success:function(data){
            if(data.status == "success"){
                getMorrisLineTopRoom(data.collection)
            }else{

            }
        },
        error: errorAjax
    })
}
function getTableOngoing(date1 = "", date2=""){
    var bs = $('#id_baseurl').val();
    if(date1 == ""){
        date1 = moment().format('YYYY-MM-DD');
    }
    if(date2 == ""){
        date2 = date1;
    }
    $.ajax({
        url : bs + ajax.url.get_ongoing_bookings + `/${date1}/${date2}`,
        type : "GET",
        dataType: "json",
        beforeSend: function(){
        },
        success:function(data){
            if(data.status == "success"){
                clearTable($('#id_tbl_ongoing'));
                var html = '';
                var col = data.collection;
                $.each(col, (index, input)=>{
                    var txtStatus = "";
                    var timeStart = moment(input.start).format('hh:mm A');
                    var timeEnd = moment(input.end).format('hh:mm A');
                    var today = new moment()
                    var start = new moment(input.start)
                    var end = new moment(input.end)
                    var diffstart = moment.duration(today.diff(start)).as('minutes');
                    var diffend = moment.duration(today.diff(end)).as('minutes');
                    console.log(diffstart,diffend)
                    if (diffstart > 0 && diffend < 0 ) {
                        // active
                        txtStatus = "<b class='font-bold col-green'>Active</b>";
                    }else if(diffend > 0){
                        txtStatus = "<b class='font-bold col-red'>Expired</b>";
                    }else if(diffstart < 0 && diffend < 0 ){
                        txtStatus = "<b class='font-bold col-blue'>Soon</b>";
                    }

                    html += '<tr style="cursor:pointer;" onclick="getDetailMeeting($(this))" data-id="'+input.booking_id+'" >';
                    html += '<td>'+timeStart + " - "+timeEnd+'</td>';
                    html += '<td>'+input.title+'</td>';
                    html += '<td>'+input.name+'</td>';
                    html += '<td>'+input.duration+"mins"+'</td>';
                    html += '<td>'+txtStatus+""+'</td>';
                    html += '</tr>';
                })
                $('#id_tbl_ongoing tbody').html(html);
                initTable($('#id_tbl_ongoing'));
                
            }else{

            }
        },
        error: errorAjax
    })
}
function getDetailMeeting(){

}

function getTodayYears(){
    var tm = moment().year(); 
    $('#id_select_years_transaction').html(tm)
    $('#id_select_years_top_room').html(tm)
}
function getMorrisLineTopRoom($data) {
    try{
        chartTransaction.destroy();
    }catch(error){

    }
    var arRoom = [];
    var dataTotal = [];
    var dataset = [];
    var arMonth = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "Desember"];
    var color = ['rgba(141, 110, 99,0.8)','rgba(255, 167, 38,0.8)','rgba(102, 187, 106,0.8)','rgba(239, 83, 80,0.8)','rgba(171, 71, 188,0.8)'];
    $.each($data, (index, item)=>{
        arRoom.push(item.name);
    })
    $.each($data, (index, item)=>{
        var datatotal = [];
        var nameiTEM = item['name']; 
        delete item['name']; 
        for(var x in item){
            datatotal.push(item[x]);
        }
        var dataS = {
            label: nameiTEM,
            data: datatotal,
            borderColor: 'rgba(0, 188, 212, 0.75)',
            backgroundColor: color[index],
            pointBorderWidth: 1
        };
        dataset.push(dataS);
    })
    var config = {
            type: 'bar',
            data: {
                labels: arMonth,
                datasets: dataset
            },
            options: {
                responsive: true,
                legend: false
            }
        };
    chartTransaction = new Chart(document.getElementById("line_chart_top_room").getContext("2d"), config);
}

function getMorrisLineTransaction($data) {
    try{
        chartTopRoom.destroy();
    }catch(error){

    }
    var arMonth = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "Desember"];
    var dataMonthTrs1 = [];
    $.each($data, (index, item)=>{
        dataMonthTrs1.push(item.total)
    })
    var config = {
            type: 'line',
            data: {
                labels: arMonth,
                datasets: [{
                    label: "Max Transaction ",
                    data: dataMonthTrs1,
                    borderColor: 'rgba(211, 47, 47,0.7)',
                    backgroundColor: 'rgba(239, 83, 80,0.3)',
                    pointBorderColor: 'rgba(0, 188, 212, 0)',
                    pointBackgroundColor: 'rgba(255, 0, 0, 0.9)',
                    pointBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                legend: false
            }
        };
    chartTopRoom = new Chart(document.getElementById("line_chart_transaction").getContext("2d"), config);
}

function getTablePantry(date1 = "", date2=""){
    if (!ajax.pantry_enabled) return;
    var bs = $('#id_baseurl').val();
    if(date1 == ""){
        date1 = moment().format('YYYY-MM-DD');
    }
    if(date2 == ""){
        date2 = date1;
    }
    $.ajax({
        url : bs + ajax.url.get_dashboard_order + `/${date1}/${date2}`,
        type : "GET",
        dataType: "json",
        beforeSend: function(){
        },
        success:function(data){
            clearTable($('#id_tbl_order_pantry'));
            if(data.status == "success"){
                var html = '';
                var col = data.collection;
                $.each(col, (index, item)=>{
                    html += `<tr>
                        <td>${item.date}</td>
                        <td>${item.package}</td>
                        <td>${item.quantity}</td>
                    </tr>`;
                })
                $('#id_tbl_order_pantry tbody').html(html);
                initTable($('#id_tbl_order_pantry'));
            }
        },
        error: errorAjax
    })
}

$('#id_export_order_pantry').on('click', function() {
    var table = $("#id_tbl_order_pantry");
    let date1 = $("#daterangepicker1").data('daterangepicker').startDate.format('YYYY-MM-DD');
    let date2 = $("#daterangepicker1").data('daterangepicker').endDate.format('YYYY-MM-DD');
    var headerRow = `<tr class="temp-header"><th colspan="3">Tanggal Filter: ${date1} s/d ${date2}</th></tr>`;

    table.find('thead').prepend(headerRow);
    table.table2excel({
        exclude: ".noExl",
        name: "Pantry Order",
        filename: "Pantry Order.xls",
        fileext: ".xls", 
        exclude_img: true, 
        exclude_links: true, 
        preserveColors: false 
    });

    table.find('.temp-header').remove();
});



function errorAjax(xhr, ajaxOptions, thrownError){
        $('#id_loader').html('');
        if(ajaxOptions == "parsererror"){
            var msg = "Status Code 500, Error Server bad parsing";
        }else{
            var msg ="Status Code "+ xhr.status + " Please check your connection !!!";
        }
}
