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
import { Link as RouterLink } from "react-router-dom";
import T from "i18n-react/dist/i18n-react";
import { Box, Button, Link, Rating } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import MuiDropdown from "openstack-uicore-foundation/lib/components/mui/dropdown";
import {
  exportFeedbackReport,
  FEEDBACK_REPORT_COLUMNS,
  getFeedbackReport,
  getFeedbackReportColumnLabel,
  getFeedbackReportRows
} from "../../actions/report-actions";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const RATING_PRECISION = 0.1;
const GROUPS = ["feedback", "track", "presentation", "speaker"];

const FeedbackReportPage = ({
  match,
  currentSummit,
  events,
  getFeedbackReport,
  exportFeedbackReport
}) => {
  const [group, setGroup] = useState("feedback");
  const [term, setTerm] = useState("");
  // the old report listed the best rated first
  const [orderDir, setOrderDir] = useState(-DEFAULT_ORDER_DIR);
  const [currentPage, setCurrentPage] = useState(DEFAULT_CURRENT_PAGE);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const rows = getFeedbackReportRows(
    events,
    group,
    currentSummit.tracks,
    term,
    orderDir
  );
  const avgRate =
    rows.length > 0
      ? rows.reduce((sum, f) => sum + f.rate, 0) / rows.length
      : 0;
  const pageRows = rows.slice(
    (currentPage - DEFAULT_CURRENT_PAGE) * perPage,
    currentPage * perPage
  );
  const groupLabel = (value) => T.translate(`reports.filters.groups.${value}`);

  useEffect(() => {
    getFeedbackReport();
  }, []);

  const handleGroupChange = (ev) => {
    setGroup(ev.target.value);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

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
    exportFeedbackReport(group, term, orderDir);
  };

  // the group's page reads the name from the link's state
  const renderName = (row) => (
    <Link
      component={RouterLink}
      to={{
        pathname: `${match.url}/${group}/${row.id}`,
        state: { name: row.name }
      }}
    >
      {row.name}
    </Link>
  );

  const tableColumns = FEEDBACK_REPORT_COLUMNS[group].map((key) => ({
    columnKey: key,
    header: T.translate(getFeedbackReportColumnLabel(group, key)),
    ...(key === "rate" && {
      sortable: true,
      render: (row) => (
        <Rating
          value={row.rate}
          precision={RATING_PRECISION}
          size="small"
          readOnly
        />
      )
    }),
    ...(key === "name" && { render: renderName })
  }));

  return (
    <div className="container table-container">
      <h3>{T.translate("reports.feedback_report")}</h3>
      <GridToolbar
        splitAt="lg"
        searchProps={{
          term,
          onSearch: handleSearch,
          placeholder: T.translate("reports.placeholders.search_feedback")
        }}
      >
        <Box sx={{ minWidth: 200 }}>
          <MuiDropdown
            id="group_by"
            label={T.translate("reports.filters.group_by")}
            value={group}
            options={GROUPS.map((value) => ({
              value,
              label: groupLabel(value)
            }))}
            onChange={handleGroupChange}
          />
        </Box>
        <Button variant="contained" onClick={handleExport}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, my: 2 }}>
        {group === "feedback" ? (
          <>
            <Rating value={avgRate} precision={RATING_PRECISION} readOnly />
            {T.translate("reports.feedback_count", { count: rows.length })}
          </>
        ) : (
          T.translate("reports.grouped_by", { group: groupLabel(group) })
        )}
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

const mapStateToProps = ({ currentSummitState, feedbackReportState }) => ({
  currentSummit: currentSummitState.currentSummit,
  ...feedbackReportState
});

export default connect(mapStateToProps, {
  getFeedbackReport,
  exportFeedbackReport
})(FeedbackReportPage);
