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
  exportSingleTagReport,
  getSingleTagReport,
  getSingleTagReportTag,
  getSingleTagSpeakerNames
} from "../../actions/report-actions";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";

const SingleTagReportPage = ({
  match,
  tag,
  events,
  term,
  order,
  orderDir,
  currentPage,
  perPage,
  totalCount,
  getSingleTagReportTag,
  getSingleTagReport,
  exportSingleTagReport
}) => {
  const tagId = match.params.tag_id;
  const reportName = tag || T.translate("reports.tag_title", { id: tagId });

  // the events filter needs the tag name, so load the tag first
  useEffect(() => {
    // set on unmount: a superseded tag call still resolves
    let ignore = false;
    getSingleTagReportTag(tagId).then(() => {
      if (!ignore) {
        getSingleTagReport("", DEFAULT_CURRENT_PAGE, perPage, order, orderDir);
      }
    });
    return () => {
      ignore = true;
    };
  }, []);

  const handlePageChange = (page) => {
    getSingleTagReport(term, page, perPage, order, orderDir);
  };

  const handleSort = (key, dir) => {
    getSingleTagReport(term, DEFAULT_CURRENT_PAGE, perPage, key, dir);
  };

  const handlePerPageChange = (newPerPage) => {
    getSingleTagReport(term, DEFAULT_CURRENT_PAGE, newPerPage, order, orderDir);
  };

  const handleSearch = (searchTerm) => {
    getSingleTagReport(
      searchTerm,
      DEFAULT_CURRENT_PAGE,
      perPage,
      order,
      orderDir
    );
  };

  const handleExport = () => {
    exportSingleTagReport(tagId, term, order, orderDir);
  };

  const tableColumns = [
    {
      columnKey: "id",
      header: T.translate("reports.columns.event_id"),
      sortable: true
    },
    { columnKey: "title", header: T.translate("reports.columns.title") },
    {
      columnKey: "speakers",
      header: T.translate("reports.columns.speakers"),
      render: (row) => getSingleTagSpeakerNames(row)
    },
    {
      columnKey: "attending_media",
      header: T.translate("reports.columns.att_media")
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
      <Box sx={{ mb: 2 }}>
        {T.translate("reports.events_count", { count: totalCount })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={events}
        options={{ sortCol: order, sortDir: orderDir }}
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

const mapStateToProps = ({ singleTagReportState }) => ({
  ...singleTagReportState
});

export default connect(mapStateToProps, {
  getSingleTagReportTag,
  getSingleTagReport,
  exportSingleTagReport
})(SingleTagReportPage);
