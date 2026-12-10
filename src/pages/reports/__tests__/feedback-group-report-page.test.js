import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import FeedbackGroupReportPage from "../feedback-group-report-page";
import { getFeedbackGroupReport } from "../../../actions/report-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getFeedbackGroupReport: jest.fn(() => () => Promise.resolve()),
  exportFeedbackGroupReport: jest.fn(() => () => {})
}));

const feedbackRow = (id, rate, presentation, critic) => ({
  id,
  rate,
  presentation,
  speakers: "Joe Doe",
  critic,
  note: ""
});

describe("FeedbackGroupReportPage", () => {
  it("searches the loaded feedback and averages the matches without reloading", async () => {
    renderWithRedux(
      <FeedbackGroupReportPage
        match={{
          url: "/app/summits/1/reports/feedback_report/speaker/9",
          params: { group: "speaker", group_id: "9" }
        }}
        location={{ state: { name: "Joe Doe" } }}
      />,
      {
        initialState: {
          feedbackGroupReportState: {
            feedback: [
              feedbackRow(1, 3, "Keynote", "Ann Lee"),
              feedbackRow(2, 4, "Panel", "Ann Hill"),
              feedbackRow(3, 1, "Demo", "Cy Fox")
            ]
          }
        }
      }
    );

    await userEvent.type(
      screen.getByPlaceholderText("reports.placeholders.search_feedback"),
      "ann{Enter}"
    );

    expect(screen.getByText("Keynote")).toBeInTheDocument();
    expect(screen.getByText("Panel")).toBeInTheDocument();
    expect(screen.queryByText("Demo")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "3.5 Stars" })).toBeInTheDocument();
    // only the load on mount
    expect(getFeedbackGroupReport).toHaveBeenCalledTimes(1);
    expect(getFeedbackGroupReport).toHaveBeenCalledWith("speaker", "9");
  });
});
