import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Router } from "react-router-dom";
import { createMemoryHistory } from "history";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import FeedbackReportPage from "../feedback-report-page";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getFeedbackReport: jest.fn(() => () => Promise.resolve()),
  exportFeedbackReport: jest.fn(() => () => {})
}));

describe("FeedbackReportPage", () => {
  it("switches to a grouped view whose names open that group's feedback", async () => {
    const history = createMemoryHistory();
    renderWithRedux(
      <Router history={history}>
        <FeedbackReportPage
          match={{ url: "/app/summits/1/reports/feedback_report" }}
        />
      </Router>,
      {
        initialState: {
          currentSummitState: {
            currentSummit: { id: 1, tracks: [{ id: 5, name: "Cloud" }] }
          },
          feedbackReportState: {
            events: [
              {
                id: 10,
                title: "Keynote",
                isPresentation: true,
                trackId: 5,
                speakers: [],
                speakerNames: "",
                feedback: [{ id: 100, rate: 5, note: "great", critic: "Dee" }]
              }
            ]
          }
        }
      }
    );

    expect(screen.getByText("great")).toBeInTheDocument();

    await userEvent.click(
      screen.getByRole("combobox", { name: "reports.filters.group_by" })
    );
    await userEvent.click(
      screen.getByRole("option", { name: "reports.filters.groups.track" })
    );
    await userEvent.click(screen.getByRole("link", { name: "Cloud" }));

    expect(screen.queryByText("great")).not.toBeInTheDocument();
    expect(history.location).toMatchObject({
      pathname: "/app/summits/1/reports/feedback_report/track/5",
      state: { name: "Cloud" }
    });
  });
});
