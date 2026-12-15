/**
 * Copyright 2026 OpenStack Foundation
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 * http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 * */

import React, { useEffect } from "react";
import { connect } from "react-redux";
import T from "i18n-react/dist/i18n-react";
import { Breadcrumb } from "react-breadcrumbs";
import { Box, Button, IconButton, Paper, Typography } from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import MuiDropdownCheckbox from "openstack-uicore-foundation/lib/components/mui/dropdown-checkbox";
import { exportRoomReport, getRoomReport } from "../../actions/report-actions";
import { getMembersForEventCSV } from "../../actions/member-actions";
import { groupByDate } from "../../utils/methods";

const ALL = "all";

const RoomReportPage = ({
  match,
  currentSummit,
  events,
  term,
  trackIds,
  roomIds,
  typeIds,
  order,
  orderDir,
  getRoomReport,
  exportRoomReport,
  getMembersForEventCSV
}) => {
  const reportName = T.translate("reports.room_metrics_report");
  const rooms = currentSummit.locations.filter(
    (l) => l.class_name === "SummitVenueRoom"
  );
  const days = groupByDate(events, "day", "start_date");

  useEffect(() => {
    getRoomReport("", [], [], [], order, orderDir);
  }, []);

  const handleSort = (key, dir) => {
    getRoomReport(term, trackIds, roomIds, typeIds, key, dir);
  };

  const handleSearch = (searchTerm) => {
    getRoomReport(searchTerm, trackIds, roomIds, typeIds, order, orderDir);
  };

  // the dropdown's "all" option means no filter
  const toIds = (value) => (value.includes(ALL) ? [] : value);
  const toValue = (ids) => (ids.length > 0 ? ids : [ALL]);

  const handleTracksChange = (ev) => {
    getRoomReport(
      term,
      toIds(ev.target.value),
      roomIds,
      typeIds,
      order,
      orderDir
    );
  };

  const handleRoomsChange = (ev) => {
    getRoomReport(
      term,
      trackIds,
      toIds(ev.target.value),
      typeIds,
      order,
      orderDir
    );
  };

  const handleTypesChange = (ev) => {
    getRoomReport(
      term,
      trackIds,
      roomIds,
      toIds(ev.target.value),
      order,
      orderDir
    );
  };

  const handleExport = () => {
    exportRoomReport();
  };

  const tableColumns = [
    { columnKey: "id", header: T.translate("reports.columns.event_id") },
    {
      columnKey: "start_date",
      header: T.translate("reports.columns.time"),
      sortable: true,
      render: (row) => row.time
    },
    {
      columnKey: "code",
      header: T.translate("reports.columns.code"),
      render: (row) => row.track?.code
    },
    {
      columnKey: "title",
      header: T.translate("reports.columns.event"),
      sortable: true
    },
    {
      columnKey: "location",
      header: T.translate("reports.columns.room"),
      sortable: true,
      render: (row) => row.location?.name
    },
    {
      columnKey: "venue",
      header: T.translate("reports.columns.venue"),
      render: (row) => row.location?.venue?.name
    },
    {
      columnKey: "capacity",
      header: T.translate("reports.columns.capacity"),
      align: "center",
      render: (row) => row.location?.capacity
    },
    {
      columnKey: "speakers",
      header: T.translate("reports.columns.speakers"),
      align: "center",
      render: (row) => row.speakers?.length ?? 0
    },
    {
      columnKey: "scheduled",
      header: T.translate("reports.columns.scheduled"),
      align: "center"
    },
    {
      columnKey: "attendance_count",
      header: T.translate("reports.columns.total_entries"),
      align: "center"
    },
    {
      columnKey: "attendees",
      header: "",
      align: "center",
      render: (row) => (
        <IconButton
          aria-label={T.translate("reports.download_attendees")}
          title={T.translate("reports.download_attendees")}
          onClick={() => getMembersForEventCSV(row)}
        >
          <DownloadIcon />
        </IconButton>
      )
    }
  ];

  return (
    <div className="container table-container">
      <Breadcrumb data={{ title: reportName, pathname: match.url }} />
      <h3>{reportName}</h3>
      <GridToolbar
        splitAt="lg"
        searchProps={{
          term,
          onSearch: handleSearch,
          placeholder: T.translate("reports.placeholders.search")
        }}
      >
        <Button variant="contained" onClick={handleExport}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ display: "flex", gap: 2 }}>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="tracks"
            label={T.translate("reports.filters.tracks")}
            allLabel={T.translate("reports.filters.all_tracks")}
            value={toValue(trackIds)}
            options={currentSummit.tracks}
            onChange={handleTracksChange}
          />
        </Box>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="rooms"
            label={T.translate("reports.filters.rooms")}
            allLabel={T.translate("reports.filters.all_rooms")}
            value={toValue(roomIds)}
            options={rooms}
            onChange={handleRoomsChange}
          />
        </Box>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="types"
            label={T.translate("reports.filters.types")}
            allLabel={T.translate("reports.filters.all_types")}
            value={toValue(typeIds)}
            options={currentSummit.event_types}
            onChange={handleTypesChange}
          />
        </Box>
      </Box>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.events_count", { count: events.length })}
      </Box>
      {Object.entries(days).map(([day, rows]) => (
        <Paper key={day} variant="outlined" sx={{ mb: 3, overflow: "hidden" }}>
          <Typography
            variant="h6"
            sx={{ px: 2, py: 1.5, borderBottom: 1, borderColor: "divider" }}
          >
            {day}
          </Typography>
          <MuiTable
            columns={tableColumns}
            data={rows}
            options={{ sortCol: order, sortDir: orderDir }}
            onSort={handleSort}
          />
        </Paper>
      ))}
    </div>
  );
};

const mapStateToProps = ({ currentSummitState, roomReportState }) => ({
  currentSummit: currentSummitState.currentSummit,
  ...roomReportState
});

export default connect(mapStateToProps, {
  getRoomReport,
  exportRoomReport,
  getMembersForEventCSV
})(RoomReportPage);
