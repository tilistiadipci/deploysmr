function renderBookingDetail(collection) {
    // Format waktu booking
    const orderForTime = moment(collection.start).format("DD MMM YYYY, HH:mm") + 
                         " - " + 
                         moment(collection.end).format("HH:mm");

    // Siapkan rows untuk tabel
    const rows = [
        ["Booking ID", collection.booking_id],
        ["Booking Title", collection.title],
        ["Room", `${collection.building_name} - ${collection.room_name}`],
        ["PIC/Organizer", collection.pic],
        ["Date & Time", orderForTime],
        ["Duration (min)", collection.total_duration],
    ];

    if (collection.extended_duration > 0) {
        rows.push(["Extended (min)", collection.extended_duration]);
    }

    if (collection.is_canceled == 1) {
        rows.push(["Canceled By", collection.canceled_by]);
        rows.push(["Cancel Note", collection.canceled_note])
    }

    if (collection.is_rescheduled == 1) {
        rows.push(["Rescheduled Meeting", "Yes"]);
    }

    return `
        <div class="swal-section-title">Booking Detail</div>
        <table class="swal-table">
            <tbody>
                ${rows.map(([label, value]) => `
                    <tr>
                        <th>${label}</th>
                        <td>${value ?? "-"}</td>
                    </tr>
                `).join("")}
            </tbody>
        </table>
    `;
}

function openPopupDetail(row, bookingId) {
    // get booking detail
    let collection = bookings[bookingId];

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
                ${renderBookingDetail(collection)}
            </div>
        `,
	});
}
