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
import { Box, Button, Typography } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import MuiDropdown from "openstack-uicore-foundation/lib/components/mui/dropdown";
import MuiDropdownCheckbox from "openstack-uicore-foundation/lib/components/mui/dropdown-checkbox";
import {
  exportSmartPresentationReport,
  getSmartPresentationColumns,
  getSmartPresentationReport,
  getSmartPresentationTrackCounts,
  SMART_PRESENTATION_COLUMNS
} from "../../actions/report-actions";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";

const ALL = "all";

const SmartPresentationReportPage = ({
  match,
  currentSummit,
  events,
  term,
  trackIds,
  published,
  status,
  columns,
  order,
  orderDir,
  currentPage,
  perPage,
  totalCount,
  trackCounts,
  getSmartPresentationReport,
  getSmartPresentationTrackCounts,
  exportSmartPresentationReport
}) => {
  const reportName = T.translate("reports.presentation_report");

  // every change keeps the other choices; only paging keeps the page.
  // resolves with the choices it loaded
  const load = (changes) => {
    const next = {
      term,
      trackIds,
      published,
      status,
      columns,
      page: DEFAULT_CURRENT_PAGE,
      perPage,
      order,
      orderDir,
      ...changes
    };
    return getSmartPresentationReport(
      next.term,
      next.trackIds,
      next.published,
      next.status,
      next.columns,
      next.page,
      next.perPage,
      next.order,
      next.orderDir
    ).then(() => next);
  };

  // the track counts follow the search and filters, not the page or columns.
  // they load after the list: both use the one global loading flag
  const loadWithCounts = (changes) =>
    load(changes).then((next) =>
      getSmartPresentationTrackCounts(
        next.term,
        next.trackIds,
        next.published,
        next.status
      )
    );

  useEffect(() => {
    getSmartPresentationReport().then(() => getSmartPresentationTrackCounts());
  }, []);

  // the dropdown's "all" option means no filter
  const toIds = (value) => (value.includes(ALL) ? [] : value);
  const toValue = (ids) => (ids.length > 0 ? ids : [ALL]);

  const publishedOptions = [
    { value: "", label: T.translate("reports.filters.all") },
    { value: "1", label: T.translate("reports.filters.published") },
    { value: "0", label: T.translate("reports.filters.not_published") }
  ];

  const statusOptions = [
    { value: "", label: T.translate("reports.filters.all") },
    { value: "received", label: T.translate("reports.filters.received") },
    {
      value: "not_received",
      label: T.translate("reports.filters.not_received")
    }
  ];

  const columnOptions = SMART_PRESENTATION_COLUMNS.map((c) => ({
    value: c.key,
    label: T.translate(c.label)
  }));

  const tableColumns = [
    {
      columnKey: "id",
      header: T.translate("reports.columns.event_id"),
      sortable: true
    },
    { columnKey: "title", header: T.translate("reports.columns.title") },
    ...getSmartPresentationColumns(columns).map((c) => ({
      columnKey: c.key,
      header: T.translate(c.label),
      sortable: c.sortable,
      render: (row) => c.value(row, currentSummit)
    }))
  ];

  const countedTracks = currentSummit.tracks.filter((t) => trackCounts[t.id]);

  return (
    <div className="container table-container">
      <Breadcrumb data={{ title: reportName, pathname: match.url }} />
      <h3>{reportName}</h3>
      <GridToolbar
        splitAt="lg"
        searchProps={{
          term,
          onSearch: (searchTerm) => loadWithCounts({ term: searchTerm }),
          placeholder: T.translate("reports.placeholders.search")
        }}
      >
        <Button
          variant="contained"
          onClick={() => exportSmartPresentationReport()}
        >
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
            onChange={(ev) =>
              loadWithCounts({ trackIds: toIds(ev.target.value) })
            }
          />
        </Box>
        <Box sx={{ minWidth: 200 }}>
          <MuiDropdown
            id="published"
            label={T.translate("reports.filters.published")}
            placeholder={T.translate("reports.filters.all")}
            value={published}
            options={publishedOptions}
            onChange={(ev) => loadWithCounts({ published: ev.target.value })}
          />
        </Box>
        <Box sx={{ minWidth: 200 }}>
          <MuiDropdown
            id="status"
            label={T.translate("reports.filters.status")}
            placeholder={T.translate("reports.filters.all")}
            value={status}
            options={statusOptions}
            onChange={(ev) => loadWithCounts({ status: ev.target.value })}
          />
        </Box>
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
        <Typography variant="subtitle2">
          {T.translate("reports.track_count")}
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", columnGap: 3 }}>
          {countedTracks.map((t) => (
            <Typography key={t.id} variant="body2">
              {t.name}: {trackCounts[t.id]}
            </Typography>
          ))}
        </Box>
      </Box>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.presentations_count", { count: totalCount })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={events}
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

const mapStateToProps = ({
  currentSummitState,
  smartPresentationReportState
}) => ({
  currentSummit: currentSummitState.currentSummit,
  ...smartPresentationReportState
});

export default connect(mapStateToProps, {
  getSmartPresentationReport,
  getSmartPresentationTrackCounts,
  exportSmartPresentationReport
})(SmartPresentationReportPage);
