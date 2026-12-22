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

import React, { useEffect, useState } from "react";
import { connect } from "react-redux";
import T from "i18n-react/dist/i18n-react";
import { Breadcrumb } from "react-breadcrumbs";
import { Box, Button, Link } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import MuiDropdownCheckbox from "openstack-uicore-foundation/lib/components/mui/dropdown-checkbox";
import {
  exportPresentationVideoReport,
  getPresentationVideoReport
} from "../../actions/report-actions";
import { DEFAULT_CURRENT_PAGE, DEFAULT_PER_PAGE } from "../../utils/constants";

const ALL = "all";

const PresentationVideoReportPage = ({
  match,
  currentSummit,
  events,
  term,
  trackIds,
  roomIds,
  order,
  orderDir,
  getPresentationVideoReport,
  exportPresentationVideoReport
}) => {
  // every row is loaded, so paging happens here
  const [currentPage, setCurrentPage] = useState(DEFAULT_CURRENT_PAGE);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const reportName = T.translate("reports.presentation_video_report");
  const rooms = currentSummit.locations.filter(
    (l) => l.class_name === "SummitVenueRoom"
  );
  const pageRows = events.slice(
    (currentPage - DEFAULT_CURRENT_PAGE) * perPage,
    currentPage * perPage
  );

  useEffect(() => {
    getPresentationVideoReport("", [], [], order, orderDir);
  }, []);

  // a new search, sort or filter starts again at the first page
  const loadReport = (...args) => {
    setCurrentPage(DEFAULT_CURRENT_PAGE);
    getPresentationVideoReport(...args);
  };

  const handleSort = (key, dir) => {
    loadReport(term, trackIds, roomIds, key, dir);
  };

  const handleSearch = (searchTerm) => {
    loadReport(searchTerm, trackIds, roomIds, order, orderDir);
  };

  // the dropdown's "all" option means no filter
  const toIds = (value) => (value.includes(ALL) ? [] : value);
  const toValue = (ids) => (ids.length > 0 ? ids : [ALL]);

  const handleTracksChange = (ev) => {
    loadReport(term, toIds(ev.target.value), roomIds, order, orderDir);
  };

  const handleRoomsChange = (ev) => {
    loadReport(term, trackIds, toIds(ev.target.value), order, orderDir);
  };

  const handlePerPageChange = (newPerPage) => {
    setPerPage(newPerPage);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handleExport = () => {
    exportPresentationVideoReport();
  };

  const tableColumns = [
    {
      columnKey: "id",
      header: T.translate("reports.columns.event_id"),
      sortable: true
    },
    {
      columnKey: "start_date",
      header: T.translate("reports.columns.date_time"),
      sortable: true,
      render: (row) => row.time
    },
    {
      columnKey: "tags",
      header: T.translate("reports.columns.tags"),
      render: (row) => row.tagNames
    },
    { columnKey: "title", header: T.translate("reports.columns.event") },
    {
      columnKey: "room",
      header: T.translate("reports.columns.room"),
      render: (row) => row.location?.name
    },
    {
      columnKey: "venue",
      header: T.translate("reports.columns.venue"),
      render: (row) => row.location?.venue?.name
    },
    {
      columnKey: "youtube_id",
      header: T.translate("reports.columns.youtube_id"),
      render: (row) => row.youtubeId
    },
    {
      columnKey: "external_url",
      header: T.translate("reports.columns.external_url"),
      render: (row) =>
        row.externalUrl && (
          <Link href={row.externalUrl} target="_blank" rel="noreferrer">
            {row.externalUrl}
          </Link>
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
      </Box>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.events_count", { count: events.length })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={pageRows}
        options={{ sortCol: order, sortDir: orderDir }}
        perPage={perPage}
        totalRows={events.length}
        currentPage={currentPage}
        onPageChange={setCurrentPage}
        onPerPageChange={handlePerPageChange}
        onSort={handleSort}
      />
    </div>
  );
};

const mapStateToProps = ({
  currentSummitState,
  presentationVideoReportState
}) => ({
  currentSummit: currentSummitState.currentSummit,
  ...presentationVideoReportState
});

export default connect(mapStateToProps, {
  getPresentationVideoReport,
  exportPresentationVideoReport
})(PresentationVideoReportPage);
