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
import { Box, Button } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import {
  exportRsvpEventReport,
  getRsvpAnswerValue,
  getRsvpEventReport,
  getRsvpEventTemplate
} from "../../actions/report-actions";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";

const RsvpEventReportPage = ({
  match,
  location,
  rsvps,
  questions,
  term,
  currentPage,
  perPage,
  totalCount,
  getRsvpEventTemplate,
  getRsvpEventReport,
  exportRsvpEventReport
}) => {
  const eventId = match.params.event_id;
  // the RSVP report's Details button passes the event title
  const reportName =
    location.state?.name ??
    T.translate("reports.rsvp_event_title", { id: eventId });

  useEffect(() => {
    // set on unmount: a superseded template call still resolves
    let ignore = false;
    // result is undefined when the template call failed
    getRsvpEventTemplate(eventId).then((result) => {
      if (result && !ignore) {
        getRsvpEventReport(eventId, "", DEFAULT_CURRENT_PAGE, perPage);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  const handlePageChange = (page) => {
    getRsvpEventReport(eventId, term, page, perPage);
  };

  const handlePerPageChange = (newPerPage) => {
    getRsvpEventReport(eventId, term, DEFAULT_CURRENT_PAGE, newPerPage);
  };

  const handleSearch = (searchTerm) => {
    getRsvpEventReport(eventId, searchTerm, DEFAULT_CURRENT_PAGE, perPage);
  };

  const handleExport = () => {
    exportRsvpEventReport(eventId, term);
  };

  const tableColumns = [
    { columnKey: "pos", header: "#" },
    ...questions.map((q) => ({
      columnKey: `question_${q.id}`,
      header: q.label,
      render: (row) => getRsvpAnswerValue(row.answers, q)
    }))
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
          placeholder: T.translate("reports.placeholders.search_rsvps")
        }}
      >
        <Button variant="contained" onClick={handleExport}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ mb: 2 }}>
        {T.translate("reports.rsvps_count", { count: totalCount })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={rsvps}
        perPage={perPage}
        totalRows={totalCount}
        currentPage={currentPage}
        onPageChange={handlePageChange}
        onPerPageChange={handlePerPageChange}
      />
    </div>
  );
};

const mapStateToProps = ({ rsvpEventReportState }) => ({
  ...rsvpEventReportState
});

export default connect(mapStateToProps, {
  getRsvpEventTemplate,
  getRsvpEventReport,
  exportRsvpEventReport
})(RsvpEventReportPage);
