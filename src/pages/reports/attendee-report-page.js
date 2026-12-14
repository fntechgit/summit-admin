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
import MuiDropdown from "openstack-uicore-foundation/lib/components/mui/dropdown";
import MuiDropdownCheckbox from "openstack-uicore-foundation/lib/components/mui/dropdown-checkbox";
import {
  ATTENDEE_COLUMNS,
  exportAttendeeReport,
  getAttendeeAnswer,
  getAttendeeQuestionLabel,
  getAttendeeReport
} from "../../actions/report-actions";
import { getBadgeFeatures } from "../../actions/badge-actions";
import { getOrderExtraQuestions } from "../../actions/order-actions";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";

const ALL = "all";

// a question limited to some ticket types or features only shows when the filter allows it
const isAllowed = (allowedIds, filterIds) =>
  allowedIds.length === 0 ||
  filterIds.length === 0 ||
  allowedIds.some((id) => filterIds.includes(id));

const AttendeeReportPage = ({
  match,
  currentSummit,
  attendees,
  term,
  ticketTypeIds,
  featureIds,
  questionIds,
  order,
  orderDir,
  currentPage,
  perPage,
  totalCount,
  getAttendeeReport,
  getBadgeFeatures,
  getOrderExtraQuestions,
  exportAttendeeReport
}) => {
  const reportName = T.translate("reports.attendee_report");
  const questions = (currentSummit.attendee_extra_questions ?? []).filter(
    (q) =>
      isAllowed(q.allowed_badge_features_types ?? [], featureIds) &&
      isAllowed(q.allowed_ticket_types ?? [], ticketTypeIds)
  );
  const shownQuestions = questions.filter((q) => questionIds.includes(q.id));

  // every change keeps the other choices; only paging keeps the page
  const load = (changes) => {
    const next = {
      term,
      ticketTypeIds,
      featureIds,
      questionIds,
      page: DEFAULT_CURRENT_PAGE,
      perPage,
      order,
      orderDir,
      ...changes
    };
    getAttendeeReport(
      next.term,
      next.ticketTypeIds,
      next.featureIds,
      next.questionIds,
      next.page,
      next.perPage,
      next.order,
      next.orderDir
    );
  };

  // one after another: they share the global loading flag
  useEffect(() => {
    getAttendeeReport()
      .then(() => getBadgeFeatures())
      .then(() => getOrderExtraQuestions());
  }, []);

  // the dropdown's "all" option means no filter
  const toIds = (value) => (value.includes(ALL) ? [] : value);
  const toValue = (ids) => (ids.length > 0 ? ids : [ALL]);

  const questionOptions = questions.map((q) => ({
    value: q.id,
    label: getAttendeeQuestionLabel(q)
  }));

  const tableColumns = [
    ...ATTENDEE_COLUMNS.map((c) => ({
      columnKey: c.key,
      header: T.translate(c.label),
      sortable: c.sortable,
      render: c.value
    })),
    ...shownQuestions.map((q) => ({
      columnKey: `question_${q.id}`,
      header: getAttendeeQuestionLabel(q),
      render: (row) => getAttendeeAnswer(row, q)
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
          onSearch: (searchTerm) => load({ term: searchTerm }),
          placeholder: T.translate("reports.placeholders.search_attendees")
        }}
      >
        <Button variant="contained" onClick={() => exportAttendeeReport()}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="ticket_types"
            label={T.translate("reports.filters.ticket_types")}
            allLabel={T.translate("reports.filters.all_ticket_types")}
            value={toValue(ticketTypeIds)}
            options={currentSummit.ticket_types}
            onChange={(ev) => load({ ticketTypeIds: toIds(ev.target.value) })}
          />
        </Box>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="badge_features"
            label={T.translate("reports.filters.badge_features")}
            allLabel={T.translate("reports.filters.all_badge_features")}
            value={toValue(featureIds)}
            options={currentSummit.badge_features ?? []}
            onChange={(ev) => load({ featureIds: toIds(ev.target.value) })}
          />
        </Box>
      </Box>
      <Box sx={{ my: 2 }}>
        <MuiDropdown
          id="questions"
          label={T.translate("reports.filters.questions")}
          placeholder={T.translate("reports.placeholders.select_questions")}
          value={questionIds}
          options={questionOptions}
          onChange={(ev) => load({ questionIds: ev.target.value })}
          multiple
        />
      </Box>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.attendees_count", { count: totalCount })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={attendees}
        options={{ sortCol: order, sortDir: orderDir }}
        perPage={perPage}
        totalRows={totalCount}
        currentPage={currentPage}
        onPageChange={(page) => load({ page })}
        onPerPageChange={(newPerPage) => load({ perPage: newPerPage })}
        onSort={(key, dir) => load({ order: key, orderDir: dir })}
      />
    </div>
  );
};

const mapStateToProps = ({ currentSummitState, attendeeReportState }) => ({
  currentSummit: currentSummitState.currentSummit,
  ...attendeeReportState
});

export default connect(mapStateToProps, {
  getAttendeeReport,
  getBadgeFeatures,
  getOrderExtraQuestions,
  exportAttendeeReport
})(AttendeeReportPage);
