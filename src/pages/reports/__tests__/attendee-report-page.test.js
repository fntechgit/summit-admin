import React from "react";
import { act, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { renderWithRedux } from "../../../utils/test-utils";
import AttendeeReportPage from "../attendee-report-page";
import { getAttendeeReport } from "../../../actions/report-actions";
import { getBadgeFeatures } from "../../../actions/badge-actions";
import { getOrderExtraQuestions } from "../../../actions/order-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../actions/report-actions", () => ({
  ...jest.requireActual("../../../actions/report-actions"),
  getAttendeeReport: jest.fn(() => () => Promise.resolve()),
  exportAttendeeReport: jest.fn(() => () => {})
}));

jest.mock("../../../actions/badge-actions", () => ({
  getBadgeFeatures: jest.fn(() => () => Promise.resolve())
}));

jest.mock("../../../actions/order-actions", () => ({
  getOrderExtraQuestions: jest.fn(() => () => Promise.resolve())
}));

const initialState = (summit = {}, report = {}) => ({
  currentSummitState: {
    currentSummit: { id: 1, ticket_types: [], badge_features: [], ...summit }
  },
  attendeeReportState: {
    attendees: [],
    term: "",
    ticketTypeIds: [],
    featureIds: [],
    questionIds: [],
    order: "id",
    orderDir: 1,
    currentPage: 1,
    perPage: 10,
    totalCount: 0,
    ...report
  }
});

const renderPage = (state) =>
  renderWithRedux(
    <AttendeeReportPage
      match={{ url: "/app/summits/1/reports/attendee_report" }}
    />,
    { initialState: state }
  );

describe("AttendeeReportPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("loads the features and questions only after the list, as all use the global loading flag", async () => {
    let finishList;
    getAttendeeReport.mockImplementationOnce(
      () => () =>
        new Promise((resolve) => {
          finishList = resolve;
        })
    );

    renderPage(initialState());

    expect(getAttendeeReport).toHaveBeenCalledTimes(1);
    expect(getBadgeFeatures).not.toHaveBeenCalled();
    await act(async () => finishList());
    expect(getBadgeFeatures).toHaveBeenCalledTimes(1);
    expect(getOrderExtraQuestions).toHaveBeenCalledTimes(1);
  });

  it("shows the chosen questions the ticket type filter allows, with their answers", () => {
    renderPage(
      initialState(
        {
          attendee_extra_questions: [
            {
              id: 9,
              label: "<b>Topics</b>",
              allowed_ticket_types: [],
              allowed_badge_features_types: [],
              values: [{ id: 21, label: "Cloud" }]
            },
            {
              id: 10,
              label: "Hotel",
              allowed_ticket_types: [4],
              allowed_badge_features_types: [],
              values: []
            }
          ]
        },
        {
          attendees: [
            {
              id: 1,
              first_name: "Ann",
              last_name: "Lee",
              ticket_types: [{ type_name: "Full" }],
              extra_questions: [
                { question_id: 9, value: "21" },
                { question_id: 10, value: "Hilton" }
              ]
            }
          ],
          ticketTypeIds: [3],
          questionIds: [9, 10],
          totalCount: 1
        }
      )
    );

    const table = screen.getByRole("table");
    expect(table).toHaveTextContent("Ann Lee");
    expect(table).toHaveTextContent("Full");
    expect(table).toHaveTextContent("Topics");
    expect(table).toHaveTextContent("Cloud");
    expect(table).not.toHaveTextContent("Hotel");
    expect(table).not.toHaveTextContent("Hilton");
  });
});
