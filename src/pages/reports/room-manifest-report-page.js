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
import { Box, Button, Link, Paper, Typography } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import MuiDropdownCheckbox from "openstack-uicore-foundation/lib/components/mui/dropdown-checkbox";
import {
  exportRoomManifestReport,
  getMaterialUrl,
  getRoomManifestReport,
  getRoomManifestSpeaker
} from "../../actions/report-actions";
import { groupByDate } from "../../utils/methods";

const ALL = "all";

const RoomManifestReportPage = ({
  match,
  currentSummit,
  events,
  speakerTotal,
  term,
  trackIds,
  roomIds,
  order,
  orderDir,
  totalCount,
  getRoomManifestReport,
  exportRoomManifestReport
}) => {
  const reportName = T.translate("reports.room_manifest_report");
  const rooms = currentSummit.locations.filter(
    (l) => l.class_name === "SummitVenueRoom"
  );
  const days = groupByDate(events, "day", "start_date");

  useEffect(() => {
    getRoomManifestReport("", [], [], order, orderDir);
  }, []);

  const handleSort = (key, dir) => {
    getRoomManifestReport(term, trackIds, roomIds, key, dir);
  };

  const handleSearch = (searchTerm) => {
    getRoomManifestReport(searchTerm, trackIds, roomIds, order, orderDir);
  };

  // the dropdown's "all" option means no filter
  const toIds = (value) => (value.includes(ALL) ? [] : value);
  const toValue = (ids) => (ids.length > 0 ? ids : [ALL]);

  const handleTracksChange = (ev) => {
    getRoomManifestReport(
      term,
      toIds(ev.target.value),
      roomIds,
      order,
      orderDir
    );
  };

  const handleRoomsChange = (ev) => {
    getRoomManifestReport(
      term,
      trackIds,
      toIds(ev.target.value),
      order,
      orderDir
    );
  };

  const handleExport = () => {
    exportRoomManifestReport();
  };

  const speakerColumns = Array.from({ length: speakerTotal }, (_, i) => ({
    columnKey: `speaker_${i + 1}`,
    header: T.translate("reports.columns.speaker", { number: i + 1 }),
    cellSx: { whiteSpace: "pre-line" },
    render: (row) => getRoomManifestSpeaker(row.speakers?.[i])
  }));

  const tableColumns = [
    { columnKey: "id", header: T.translate("reports.columns.event_id") },
    {
      columnKey: "start_date",
      header: T.translate("reports.columns.time"),
      sortable: true,
      render: (row) => row.time
    },
    {
      columnKey: "title",
      header: T.translate("reports.columns.activity"),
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
      columnKey: "speaker_count",
      header: T.translate("reports.columns.speaker_count"),
      align: "center",
      render: (row) => row.speakers?.length ?? 0
    },
    {
      columnKey: "type",
      header: T.translate("reports.columns.session_type"),
      render: (row) => row.type?.name
    },
    {
      columnKey: "materials",
      header: T.translate("reports.columns.materials"),
      render: (row) =>
        row.media_uploads?.map((m) => (
          <Box key={m.id}>
            <Link href={getMaterialUrl(m)} target="_blank" rel="noreferrer">
              {m.filename}
            </Link>
          </Box>
        ))
    },
    {
      columnKey: "moderator",
      header: T.translate("reports.columns.moderator"),
      cellSx: { whiteSpace: "pre-line" },
      render: (row) => getRoomManifestSpeaker(row.moderator)
    },
    ...speakerColumns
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
      </Box>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.events_count", { count: totalCount })}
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

const mapStateToProps = ({ currentSummitState, roomManifestReportState }) => ({
  currentSummit: currentSummitState.currentSummit,
  ...roomManifestReportState
});

export default connect(mapStateToProps, {
  getRoomManifestReport,
  exportRoomManifestReport
})(RoomManifestReportPage);
