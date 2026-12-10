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
import { Box, Button, Rating } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import {
  exportFeedbackGroupReport,
  getFeedbackGroupReport,
  getFeedbackGroupRows
} from "../../actions/report-actions";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const RATING_PRECISION = 0.1;

const FeedbackGroupReportPage = ({
  match,
  location,
  feedback,
  getFeedbackGroupReport,
  exportFeedbackGroupReport
}) => {
  const { group, group_id: groupId } = match.params;
  // every row is loaded, so search, sort and paging happen here
  const [term, setTerm] = useState("");
  const [orderDir, setOrderDir] = useState(DEFAULT_ORDER_DIR);
  const [currentPage, setCurrentPage] = useState(DEFAULT_CURRENT_PAGE);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  // the feedback report links here with the group's name
  const reportName = location.state?.name ?? `${group} ${groupId}`;
  const rows = getFeedbackGroupRows(feedback, term, orderDir);
  const avgRate =
    rows.length > 0
      ? rows.reduce((sum, f) => sum + f.rate, 0) / rows.length
      : 0;
  const pageRows = rows.slice(
    (currentPage - DEFAULT_CURRENT_PAGE) * perPage,
    currentPage * perPage
  );

  useEffect(() => {
    getFeedbackGroupReport(group, groupId);
  }, []);

  const handleSearch = (searchTerm) => {
    setTerm(searchTerm);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handleSort = (key, dir) => {
    setOrderDir(dir);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handlePerPageChange = (newPerPage) => {
    setPerPage(newPerPage);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handleExport = () => {
    exportFeedbackGroupReport(group, groupId, term, orderDir);
  };

  const tableColumns = [
    {
      columnKey: "rate",
      header: T.translate("reports.columns.rate"),
      sortable: true,
      render: (row) => <Rating value={row.rate} size="small" readOnly />
    },
    {
      columnKey: "presentation",
      header: T.translate("reports.columns.presentation")
    },
    { columnKey: "speakers", header: T.translate("reports.columns.speakers") },
    { columnKey: "critic", header: T.translate("reports.columns.critic") },
    { columnKey: "note", header: T.translate("reports.columns.note") }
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
          placeholder: T.translate("reports.placeholders.search_feedback")
        }}
      >
        <Button variant="contained" onClick={handleExport}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, my: 2 }}>
        <Rating value={avgRate} precision={RATING_PRECISION} readOnly />
        {T.translate("reports.feedback_count", { count: rows.length })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={pageRows}
        options={{ sortCol: "rate", sortDir: orderDir }}
        perPage={perPage}
        totalRows={rows.length}
        currentPage={currentPage}
        onPageChange={setCurrentPage}
        onPerPageChange={handlePerPageChange}
        onSort={handleSort}
      />
    </div>
  );
};

const mapStateToProps = ({ feedbackGroupReportState }) => ({
  ...feedbackGroupReportState
});

export default connect(mapStateToProps, {
  getFeedbackGroupReport,
  exportFeedbackGroupReport
})(FeedbackGroupReportPage);
