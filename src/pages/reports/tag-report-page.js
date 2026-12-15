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
import { Box, Button, Link } from "@mui/material";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import {
  exportTagReport,
  getTagReport,
  getTagReportRows
} from "../../actions/report-actions";
import {
  DEFAULT_CURRENT_PAGE,
  DEFAULT_ORDER_DIR,
  DEFAULT_PER_PAGE
} from "../../utils/constants";

const TagReportPage = ({ match, tags, getTagReport, exportTagReport }) => {
  // every row is loaded, so search, sort and paging happen here
  const [term, setTerm] = useState("");
  const [order, setOrder] = useState("tag");
  const [orderDir, setOrderDir] = useState(DEFAULT_ORDER_DIR);
  const [currentPage, setCurrentPage] = useState(DEFAULT_CURRENT_PAGE);
  const [perPage, setPerPage] = useState(DEFAULT_PER_PAGE);
  const rows = getTagReportRows(tags, term, order, orderDir);
  const pageRows = rows.slice(
    (currentPage - DEFAULT_CURRENT_PAGE) * perPage,
    currentPage * perPage
  );

  useEffect(() => {
    getTagReport();
  }, []);

  const handleSearch = (searchTerm) => {
    setTerm(searchTerm);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handleSort = (key, dir) => {
    setOrder(key);
    setOrderDir(dir);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handlePerPageChange = (newPerPage) => {
    setPerPage(newPerPage);
    setCurrentPage(DEFAULT_CURRENT_PAGE);
  };

  const handleExport = () => {
    exportTagReport(term, order, orderDir);
  };

  const tableColumns = [
    {
      columnKey: "tag",
      header: T.translate("reports.columns.tag"),
      sortable: true,
      render: (row) => (
        <Link
          component={RouterLink}
          to={{ pathname: `${match.url}/${row.id}`, state: { name: row.tag } }}
        >
          {row.tag}
        </Link>
      )
    },
    {
      columnKey: "count",
      header: T.translate("reports.columns.count"),
      align: "center",
      sortable: true
    }
  ];

  return (
    <div className="container table-container">
      <h3>{T.translate("reports.tag_report")}</h3>
      <GridToolbar
        splitAt="lg"
        searchProps={{
          term,
          onSearch: handleSearch,
          placeholder: T.translate("reports.placeholders.search_tags")
        }}
      >
        <Button variant="contained" onClick={handleExport}>
          {T.translate("reports.export")}
        </Button>
      </GridToolbar>
      <Box sx={{ my: 2 }}>
        {T.translate("reports.tags_count", { count: rows.length })}
      </Box>
      <MuiTable
        columns={tableColumns}
        data={pageRows}
        options={{ sortCol: order, sortDir: orderDir }}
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

const mapStateToProps = ({ tagReportState }) => ({
  ...tagReportState
});

export default connect(mapStateToProps, {
  getTagReport,
  exportTagReport
})(TagReportPage);
