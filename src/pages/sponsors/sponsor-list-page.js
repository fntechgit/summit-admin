/**
 * Copyright 2019 OpenStack Foundation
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
import { Badge, Button, Tooltip, Typography } from "@mui/material";
import Box from "@mui/material/Box";
import AddIcon from "@mui/icons-material/Add";
import MuiTable from "openstack-uicore-foundation/lib/components/mui/table";
import TextLink from "openstack-uicore-foundation/lib/components/mui/text-link";
import GridToolbar from "openstack-uicore-foundation/lib/components/mui/grid-toolbar";
import {
  getLeadReportSettingsMeta,
  getSummitById,
  upsertLeadReportSettings
} from "../../actions/summit-actions";
import {
  addSponsorToSummit,
  deleteSponsor,
  getSponsors,
  importSponsorsCSV,
  updateSponsorOrder
} from "../../actions/sponsor-actions";
import Member from "../../models/member";
import { DEFAULT_CURRENT_PAGE } from "../../utils/constants";
import AddSponsorDialog from "./popup/add-sponsor-popup";
import ImportSponsorsPopup from "./popup/import-sponsors-popup";

const SponsorListPage = ({
  currentSummit,
  getSponsors,
  history,
  deleteSponsor,
  sponsors,
  totalSponsors,
  perPage,
  currentPage,
  member,
  term,
  order,
  orderDir,
  addSponsorToSummit,
  importSponsorsCSV
}) => {
  const [showAddSponsorModal, setShowAddSponsorModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  useEffect(() => {
    if (currentSummit) {
      getSponsors(term, currentPage, perPage, order, orderDir);
    }
  }, [currentSummit, term, perPage, order, orderDir, currentPage]);

  const handleOnSearch = (searchTerm) => {
    getSponsors(searchTerm, DEFAULT_CURRENT_PAGE, perPage, order, orderDir);
  };

  const getEditUrl = (sponsorId) =>
    `/app/summits/${currentSummit.id}/sponsors/${sponsorId}`;

  const handleEdit = (sponsor) => {
    history.push(getEditUrl(sponsor.id));
  };

  const handleDelete = (sponsorId) => {
    deleteSponsor(sponsorId);
  };

  const handleNewSponsor = (sponsor) =>
    addSponsorToSummit(sponsor).then(() =>
      getSponsors(term, DEFAULT_CURRENT_PAGE, perPage, order, orderDir).catch(
        () => {}
      )
    );

  const handlePreviewImport = (file) => importSponsorsCSV(file, true);

  const handleImport = (file) =>
    importSponsorsCSV(file, false).then((report) => {
      getSponsors(term, DEFAULT_CURRENT_PAGE, perPage, order, orderDir).catch(
        () => {}
      );
      return report;
    });

  const handlePageChange = (page) => {
    getSponsors(term, page, perPage, order, orderDir);
  };
  const handlePerPageChange = (newPerPage) => {
    getSponsors(term, DEFAULT_CURRENT_PAGE, newPerPage, order, orderDir);
  };
  const handleSort = (key, dir) => {
    getSponsors(term, currentPage, perPage, key, dir);
  };

  const handleOpenAddSponsorPopup = () => {
    setShowAddSponsorModal(true);
  };

  const handleCloseAddSponsorPopup = () => {
    setShowAddSponsorModal(false);
  };

  const memberObj = new Member(member);
  const canAddSponsors = memberObj.canAddSponsors();
  const canDeleteSponsors = memberObj.canDeleteSponsors();

  const columns = [
    { columnKey: "id", header: T.translate("sponsor_list.id"), sortable: true },
    {
      columnKey: "company_name",
      header: T.translate("sponsor_list.company"),
      sortable: true,
      render: (row) => (
        <TextLink href={getEditUrl(row.id)} onNavigate={history.push}>
          {row.company_name}
        </TextLink>
      )
    },
    {
      columnKey: "sponsorships",
      header: T.translate("sponsor_list.sponsorships"),
      render: (row) =>
        row.sponsorships.map((s) => (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Typography sx={{ mr: "15px", lineHeight: "1.25rem" }}>
              {s.type?.type?.name}
            </Typography>
            <Tooltip
              title={
                <Box>
                  <Typography
                    variant="subtitle2"
                    sx={{ fontSize: "14px", fontWeight: "bold" }}
                  >
                    {T.translate("sponsor_list.add_ons")}
                  </Typography>
                  {s.add_ons.map((a) => (
                    <Typography
                      key={a.name}
                      sx={{ fontSize: "12px", lineHeight: "20px" }}
                    >
                      {a.name}
                    </Typography>
                  ))}
                </Box>
              }
              arrow
              placement="top"
            >
              <Badge
                badgeContent={s.add_ons.length}
                slotProps={{
                  badge: {
                    sx: {
                      backgroundColor: "#EAEDF4",
                      color: "#000",
                      minWidth: 20,
                      height: 20,
                      fontWeight: "500",
                      fontSize: "0.75rem",
                      borderRadius: "100px",
                      ml: "10px"
                    }
                  }
                }}
              />
            </Tooltip>
          </Box>
        ))
    },
    {
      columnKey: "documents",
      header: T.translate("sponsor_list.documents"),
      render: (row) =>
        `${row?.sponsorservices_statistics?.documents_qty || 0} ${T.translate(
          "sponsor_list.documents"
        ).toLowerCase()}`
    },
    {
      columnKey: "forms",
      header: T.translate("sponsor_list.forms"),
      render: (row) =>
        `${row?.sponsorservices_statistics?.forms_qty || 0} ${T.translate(
          "sponsor_list.forms"
        ).toLowerCase()}`
    },
    {
      columnKey: "purchases",
      header: T.translate("sponsor_list.purchases"),
      render: (row) =>
        `${row?.sponsorservices_statistics?.purchases_qty || 0} ${T.translate(
          "sponsor_list.purchases"
        ).toLowerCase()}`
    },
    {
      columnKey: "pages",
      header: T.translate("sponsor_list.pages"),
      render: (row) =>
        `${row?.sponsorservices_statistics?.pages_qty || 0} ${T.translate(
          "sponsor_list.pages"
        ).toLowerCase()}`
    }
  ];

  if (!currentSummit.id) return <div />;

  return (
    <div className="container table-container">
      <h3> {T.translate("sponsor_list.sponsor_list")}</h3>
      <GridToolbar
        searchProps={{
          onSearch: handleOnSearch,
          term,
          placeholder: T.translate(
            "inventory_item_list.placeholders.search_inventory_items"
          ),
          debounced: true
        }}
      >
        {canAddSponsors && (
          <>
            <Button variant="outlined" onClick={() => setShowImportModal(true)}>
              {T.translate("sponsor_list.import.button")}
            </Button>
            <Button
              variant="contained"
              onClick={() => handleOpenAddSponsorPopup()}
              startIcon={<AddIcon />}
            >
              {T.translate("sponsor_list.add_sponsor")}
            </Button>
          </>
        )}
      </GridToolbar>
      <Box sx={{ mb: 2 }}>{totalSponsors} sponsors</Box>

      {sponsors.length === 0 && (
        <div>{T.translate("sponsor_list.no_sponsors")}</div>
      )}

      {sponsors.length > 0 && (
        <div>
          <MuiTable
            data={sponsors}
            columns={columns}
            options={{ sortCol: order, sortDir: orderDir }}
            totalRows={totalSponsors}
            perPage={perPage}
            currentPage={currentPage}
            getName={(item) => item.company_name}
            onEdit={handleEdit}
            onDelete={canDeleteSponsors ? handleDelete : null}
            onPageChange={handlePageChange}
            onPerPageChange={handlePerPageChange}
            onSort={handleSort}
          />
        </div>
      )}

      {showAddSponsorModal && (
        <AddSponsorDialog
          onClose={handleCloseAddSponsorPopup}
          onSubmit={handleNewSponsor}
          summitId={currentSummit.id}
        />
      )}

      {showImportModal && (
        <ImportSponsorsPopup
          onClose={() => setShowImportModal(false)}
          onPreview={handlePreviewImport}
          onImport={handleImport}
        />
      )}
    </div>
  );
};

const mapStateToProps = ({
  loggedUserState,
  currentSummitState,
  currentSponsorListState,
  currentSummitSponsorshipListState
}) => ({
  availableLeadReportColumns: currentSummitState.available_lead_report_columns,
  summitLeadReportColumns: currentSummitState.lead_report_settings,
  currentSummit: currentSummitState.currentSummit,
  allSponsorships: currentSummitSponsorshipListState.sponsorships,
  member: loggedUserState.member,
  ...currentSponsorListState
});

export default connect(mapStateToProps, {
  getLeadReportSettingsMeta,
  getSummitById,
  getSponsors,
  deleteSponsor,
  updateSponsorOrder,
  upsertLeadReportSettings,
  addSponsorToSummit,
  importSponsorsCSV
})(SponsorListPage);
