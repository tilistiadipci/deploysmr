function renderTransactionTable(collection) {

	let orderForDate =
		moment(collection.booking_date).format("DD MMM YYYY") +
		" " +
		moment(collection.booking_start).format("HH:mm A") +
		" - " +
		moment(collection.booking_end).format("HH:mm A");
	const rows = [
		["Package", collection.pantry_package_name],
		["Transaksi ID", collection.pantry_transaksi_id],
		["Booking Title", collection.booking_title],
		[
			"Location",
			collection.building_name +
				" - " +
				collection.room_name +
				" - " +
				collection.building_floor_name,
		],
		["Organized By", collection.employee_organize],
		["Order For Time", orderForDate],
	];

    let orderStatusName = collection.order_status_name;
    if (collection.order_status == 5) {
        orderStatusName = `<span style="color: red">${orderStatusName}</span>`
    }

    rows.push(["Last Status", orderStatusName]);

    // reject admin
    if (collection.approval_head == 1 && collection.rejected_pantry_by != "") {
        rows.push(["Rejected SO/Admin", collection.rejected_pantry_by]);
    }

    // reject head
    if (collection.employee_head != "" && collection.approval_head == 2) {
        rows.push(["Rejected Head", collection.employee_head]);
    }

    // approved head
    if (collection.employee_head != "" && collection.approval_head == 1)
    {
        rows.push(["Approved Head", collection.employee_head]);
    }

    // approved admin
    if (collection.employee_approve != "" && collection.order_status == 1)
    {
        rows.push(["Approved SO/Admin", collection.employee_approve]);
    }

    rows.push(
        ["Note", collection.note],
		["Reject Note", collection.note_reject],
		["Cancel Note", collection.note_canceled],
    )

	return `
        <div class="swal-section-title">Transaction Order</div>
        <table class="swal-table">
            <tbody>
                ${rows
                    .map(
                        ([label, value]) => `
                    <tr>
                        <th width="35%">${label}</th>
                        <td>${value ?? "-"}</td>
                    </tr>`
                    )
                    .join("")}
            </tbody>
        </table>
    `;
}

function renderOrderDetailTable(orderDetail) {
	let rows = "";

	if (orderDetail.length > 0) {
		rows = orderDetail
			.map(
				(item, index) => `
                        <tr>
                            <td class="center">${index + 1}</td>
                            <td>${item.name}</td>
                            <td class="center">${item.qty}</td>
                            <td>${item.note}</td>
                        </tr>`
			)
			.join("");
	} else {
		rows = `
            <tr>
                <td colspan="4" class="center">No data available</td>
            </tr>
        `;
	}

	return `
        <div class="swal-section-title" style="margin-top:20px;">Order Detail</div>
        <table class="swal-table striped">
            <thead>
                <tr>
                    <th class="center" style="width: 40px">No</th>
                    <th>Item</th>
                    <th class="center" style="width: 60px">Qty</th>
                    <th>Note</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>
    `;
}

function showOrderModal(collection) {
	Swal.fire({
		title: "",
		width: "800px",
		customClass: "swal-wide",
		showConfirmButton: false,
		showCancelButton: true,
		cancelButtonColor: "#d33",
		cancelButtonText: "Close",
		html: `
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
                .center {
                    text-align: center;
                }
            </style>

            <div style="margin-top:5px; text-align:left;">
                ${renderTransactionTable(collection)}
                ${renderOrderDetailTable(collection.order_detail)}
            </div>
        `,
	});
}
