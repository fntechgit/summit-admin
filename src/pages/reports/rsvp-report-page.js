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
import { Box, Button } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import history from "../../history";
import { exportRsvpReport, getRsvpReport } from "../../actions/report-actions";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";

const RsvpReportPage = ({
  match,
  events,
  term,
  order,
  orderDir,
  currentPage,
  perPage,
  totalCount,
  getRsvpReport,
  exportRsvpReport
}) => {
  useEffect(() => {
    getRsvpReport(term, DEFAULT_CURRENT_PAGE, perPage, order, orderDir);
  }, []);

  const handlePageChange = (page) => {
    getRsvpReport(term, page, perPage, order, orderDir);
  };

  const handleSort = (key, dir) => {
    getRsvpReport(term, DEFAULT_CURRENT_PAGE, perPage, key, dir);
  };

  const handlePerPageChange = (newPerPage) => {
    getRsvpReport(term, DEFAULT_CURRENT_PAGE, newPerPage, order, orderDir);
  };

  const handleSearch = (searchTerm) => {
    getRsvpReport(searchTerm, DEFAULT_CURRENT_PAGE, perPage, order, orderDir);
  };

  const handleExport = () => {
    exportRsvpReport(term, order, orderDir);
  };

  // the RSVP event report reads the title from location state
  const handleDetails = (event) => {
    history.push(`${match.url}/${event.id}`, { name: event.title });
  };

  const tableColumns = [
    { columnKey: "id", header: T.translate("general.id"), sortable: true },
    {
      columnKey: "title",
      header: T.translate("reports.columns.title"),
      sortable: true
    },
    {
      columnKey: "start_date",
      header: T.translate("reports.columns.start_date"),
      sortable: true
    },
    {
      columnKey: "end_date",
      header: T.translate("reports.columns.end_date"),
      sortable: true
    },
    {
      columnKey: "rsvp_regular_count",
      header: T.translate("reports.columns.rsvps")
    },
    {
      columnKey: "rsvp_wait_count",
      header: T.translate("reports.columns.wait_list")
    },
    {
      columnKey: "details",
      header: "",
      align: "center",
      width: 86,
      cellSx: { p: 0 },
      render: (row) => (
        <Button
          variant="text"
          sx={{ color: "primary.main" }}
          size="small"
          onClick={() => handleDetails(row)}
        >
          {T.translate("reports.details")}
        </Button>
      )
    }
  ];

  const tableOptions = { sortCol: order, sortDir: orderDir };

  return (
    <div className="container table-container">
      <h3>{T.translate("reports.rsvp_report")}</h3>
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
      <Box sx={{ mb: 2 }}>
        {T.translate("reports.activities", { count: totalCount })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={events}
        options={tableOptions}
        perPage={perPage}
        totalRows={totalCount}
        currentPage={currentPage}
        onPageChange={handlePageChange}
        onPerPageChange={handlePerPageChange}
        onSort={handleSort}
      />
    </div>
  );
};

const mapStateToProps = ({ rsvpReportState }) => ({
  ...rsvpReportState
});

export default connect(mapStateToProps, {
  getRsvpReport,
  exportRsvpReport
})(RsvpReportPage);
