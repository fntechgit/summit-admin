import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import history from "../../../history";
import RsvpReportPage from "../rsvp-report-page";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../history", () => ({
  __esModule: true,
  default: { push: jest.fn() }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getRsvpReport: jest.fn(() => () => Promise.resolve()),
  exportRsvpReport: jest.fn(() => () => Promise.resolve())
}));

describe("RsvpReportPage", () => {
  it("opens the RSVP event report with the event title in location state", async () => {
    renderWithRedux(
      <RsvpReportPage match={{ url: "/app/summits/1/reports/rsvp_report" }} />,
      {
        initialState: {
          rsvpReportState: {
            events: [{ id: 7, title: "Keynote" }],
            term: "",
            order: "start_date",
            orderDir: 1,
            currentPage: 1,
            perPage: 10,
            totalCount: 1
          }
        }
      }
    );

    await userEvent.click(
      screen.getByRole("button", { name: "reports.details" })
    );

    expect(history.push).toHaveBeenCalledWith(
      "/app/summits/1/reports/rsvp_report/7",
      { name: "Keynote" }
    );
  });
});
