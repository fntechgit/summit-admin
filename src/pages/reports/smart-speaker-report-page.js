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
import { Box, Button, Checkbox, FormControlLabel } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import MuiDropdown from "openstack-uicore-foundation/lib/components/mui/dropdown";
import MuiDropdownCheckbox from "openstack-uicore-foundation/lib/components/mui/dropdown-checkbox";
import {
  exportSmartSpeakerReport,
  getSmartSpeakerColumns,
  getSmartSpeakerReport,
  SMART_SPEAKER_COLUMNS,
  SMART_SPEAKER_FIXED_COLUMNS
} from "../../actions/report-actions";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";

const ALL = "all";

// the statuses summit-api can filter speakers on
const SELECTION_STATUSES = ["accepted", "alternate", "rejected"];

const SmartSpeakerReportPage = ({
  match,
  currentSummit,
  speakers,
  term,
  trackIds,
  selectionPlanIds,
  selectionStatuses,
  onlyPublished,
  columns,
  order,
  orderDir,
  currentPage,
  perPage,
  totalCount,
  getSmartSpeakerReport,
  exportSmartSpeakerReport
}) => {
  const reportName = T.translate("reports.speaker_report");

  // every change keeps the other choices; only paging keeps the page
  const load = (changes) => {
    const next = {
      term,
      trackIds,
      selectionPlanIds,
      selectionStatuses,
      onlyPublished,
      columns,
      page: DEFAULT_CURRENT_PAGE,
      perPage,
      order,
      orderDir,
      ...changes
    };
    getSmartSpeakerReport(
      next.term,
      next.trackIds,
      next.selectionPlanIds,
      next.selectionStatuses,
      next.onlyPublished,
      next.columns,
      next.page,
      next.perPage,
      next.order,
      next.orderDir
    );
  };

  useEffect(() => {
    getSmartSpeakerReport();
  }, []);

  // the dropdown's "all" option means no filter
  const toIds = (value) => (value.includes(ALL) ? [] : value);
  const toValue = (ids) => (ids.length > 0 ? ids : [ALL]);

  const selectionStatusOptions = SELECTION_STATUSES.map((s) => ({
    value: s,
    label: T.translate(`filters.selection_status_filter.options.${s}`)
  }));

  const columnOptions = SMART_SPEAKER_COLUMNS.map((c) => ({
    value: c.key,
    label: T.translate(c.label)
  }));

  const tableColumns = [
    ...SMART_SPEAKER_FIXED_COLUMNS,
    ...getSmartSpeakerColumns(columns)
  ].map((c) => ({
    columnKey: c.key,
    header: T.translate(c.label),
    sortable: c.sortable,
    render: (row) => c.value(row, currentSummit)
  }));

  return (
    <div className="container table-container">
      <Breadcrumb data={{ title: reportName, pathname: match.url }} />
      <h3>{reportName}</h3>
      <GridToolbar
        splitAt="lg"
        searchProps={{
          term,
          onSearch: (searchTerm) => load({ term: searchTerm }),
          placeholder: T.translate("reports.placeholders.search_speakers")
        }}
      >
        <Button variant="contained" onClick={() => exportSmartSpeakerReport()}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="tracks"
            label={T.translate("reports.filters.tracks")}
            allLabel={T.translate("reports.filters.all_tracks")}
            value={toValue(trackIds)}
            options={currentSummit.tracks}
            onChange={(ev) => load({ trackIds: toIds(ev.target.value) })}
          />
        </Box>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdownCheckbox
            name="selection_plans"
            label={T.translate("reports.filters.selection_plans")}
            allLabel={T.translate("reports.filters.all_selection_plans")}
            value={toValue(selectionPlanIds)}
            options={currentSummit.selection_plans}
            onChange={(ev) =>
              load({ selectionPlanIds: toIds(ev.target.value) })
            }
          />
        </Box>
        <Box sx={{ minWidth: 250 }}>
          <MuiDropdown
            id="selection_statuses"
            label={T.translate("reports.filters.selection_status")}
            placeholder={T.translate("reports.filters.all")}
            value={selectionStatuses}
            options={selectionStatusOptions}
            onChange={(ev) => load({ selectionStatuses: ev.target.value })}
            multiple
          />
        </Box>
        <FormControlLabel
          label={T.translate("reports.filters.only_on_schedule")}
          control={
            <Checkbox
              checked={onlyPublished}
              onChange={(ev) => load({ onlyPublished: ev.target.checked })}
            />
          }
        />
      </Box>
      <Box sx={{ my: 2 }}>
        <MuiDropdown
          id="columns"
          label={T.translate("reports.filters.columns")}
          placeholder={T.translate("reports.placeholders.select_fields")}
          value={columns}
          options={columnOptions}
          onChange={(ev) => load({ columns: ev.target.value })}
          multiple
        />
      </Box>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.speakers_count", { count: totalCount })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={speakers}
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

const mapStateToProps = ({ currentSummitState, smartSpeakerReportState }) => ({
  currentSummit: currentSummitState.currentSummit,
  ...smartSpeakerReportState
});

export default connect(mapStateToProps, {
  getSmartSpeakerReport,
  exportSmartSpeakerReport
})(SmartSpeakerReportPage);
