import React from "react";
import { screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import SmartSpeakerReportPage from "../smart-speaker-report-page";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getSmartSpeakerReport: jest.fn(() => () => Promise.resolve()),
  exportSmartSpeakerReport: jest.fn(() => () => {})
}));

describe("SmartSpeakerReportPage", () => {
  it("shows the fixed columns and only the chosen ones", () => {
    renderWithRedux(
      <SmartSpeakerReportPage
        match={{ url: "/app/summits/1/reports/speaker_report" }}
      />,
      {
        initialState: {
          currentSummitState: {
            currentSummit: { id: 1, tracks: [], selection_plans: [] }
          },
          smartSpeakerReportState: {
            speakers: [
              {
                id: 1,
                first_name: "Ann",
                last_name: "Lee",
                email: "ann@test.com",
                bio: "Not shown",
                all_presentations: [100],
                all_moderated_presentations: [101],
                registered: true,
                summit_assistance: { is_confirmed: false },
                presentations: [],
                moderatedPresentations: []
              }
            ],
            term: "",
            trackIds: [],
            selectionPlanIds: [],
            selectionStatuses: [],
            onlyPublished: false,
            columns: ["email", "confirmed"],
            order: "id",
            orderDir: 1,
            currentPage: 1,
            perPage: 10,
            totalCount: 1
          }
        }
      }
    );

    const table = screen.getByRole("table");
    expect(table).toHaveTextContent("Ann Lee");
    expect(table).toHaveTextContent(
      "reports.roles.speaker / reports.roles.moderator"
    );
    expect(table).toHaveTextContent("Yes");
    expect(table).toHaveTextContent("ann@test.com");
    expect(table).toHaveTextContent("reports.columns.willing_to_speak");
    expect(table).toHaveTextContent("No");
    expect(table).not.toHaveTextContent("reports.columns.bio");
    expect(table).not.toHaveTextContent("Not shown");
  });
});
