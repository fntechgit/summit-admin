import React from "react";
import flushPromises from "flush-promises";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import {
  getRsvpEventReport,
  getRsvpEventTemplate
} from "../../../actions/report-actions";
import RsvpEventReportPage from "../rsvp-event-report-page";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("react-breadcrumbs", () => ({
  Breadcrumb: () => null
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getRsvpEventTemplate: jest.fn(),
  getRsvpEventReport: jest.fn(() => () => Promise.resolve()),
  exportRsvpEventReport: jest.fn(() => () => Promise.resolve())
}));

describe("RsvpEventReportPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ["fails", undefined, 0],
    ["loads", { response: {} }, 1]
  ])(
    "loads the RSVPs only when the template call succeeds (template %s)",
    async (_, templateResult, reportCalls) => {
      getRsvpEventTemplate.mockReturnValue(() =>
        Promise.resolve(templateResult)
      );

      renderWithRedux(
        <RsvpEventReportPage
          match={{
            url: "/app/summits/1/reports/rsvp_report/7",
            params: { event_id: "7" }
          }}
          location={{}}
        />,
        {
          initialState: {
            rsvpEventReportState: {
              rsvps: [],
              questions: [],
              term: "",
              currentPage: 1,
              perPage: 10,
              totalCount: 0
            }
          }
        }
      );

      await flushPromises();

      expect(getRsvpEventReport).toHaveBeenCalledTimes(reportCalls);
    }
  );
});
