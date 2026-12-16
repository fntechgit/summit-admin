import React from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import PresentationVideoReportPage from "../presentation-video-report-page";
import { getPresentationVideoReport } from "../../../actions/report-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getPresentationVideoReport: jest.fn(() => () => Promise.resolve()),
  exportPresentationVideoReport: jest.fn(() => () => {})
}));

const ROW_COUNT = 12;

describe("PresentationVideoReportPage", () => {
  it("pages through the loaded presentations without reloading them", async () => {
    renderWithRedux(
      <PresentationVideoReportPage
        match={{ url: "/app/summits/1/reports/presentation_video_report" }}
      />,
      {
        initialState: {
          currentSummitState: {
            currentSummit: { id: 1, tracks: [], locations: [] }
          },
          presentationVideoReportState: {
            events: Array.from({ length: ROW_COUNT }, (_, i) => ({
              id: i + 1,
              title: `Talk ${i + 1}`
            })),
            term: "",
            trackIds: [],
            roomIds: [],
            order: "start_date",
            orderDir: 1
          }
        }
      }
    );

    expect(screen.getByText("Talk 10")).toBeInTheDocument();
    expect(screen.queryByText("Talk 11")).not.toBeInTheDocument();

    // the table shows its pager above and below the rows
    const [nextPage] = screen.getAllByRole("button", {
      name: "mui_table.next_page"
    });
    await userEvent.click(nextPage);

    expect(screen.getByText("Talk 12")).toBeInTheDocument();
    expect(screen.queryByText("Talk 1")).not.toBeInTheDocument();
    // only the load on mount
    expect(getPresentationVideoReport).toHaveBeenCalledTimes(1);
  });
});
