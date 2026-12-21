import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Provider } from "react-redux";
import { createStore, combineReducers, applyMiddleware } from "redux";
import thunk from "redux-thunk";
import CheckInLogPanel from "../check-in-log-panel";
import attendeeCheckInLogReducer from "../../../../reducers/attendees/attendee-check-in-log-reducer";
import {
  getAttendeeCheckInLogs,
  exportAttendeeCheckInLogs,
  REQUEST_ATTENDEE_CHECK_IN_LOGS,
  RECEIVE_ATTENDEE_CHECK_IN_LOGS
} from "../../../../actions/attendee-check-in-log-actions";

jest.mock("i18n-react/dist/i18n-react", () => ({
  __esModule: true,
  default: { translate: (key) => key }
}));

jest.mock("../../../../actions/attendee-check-in-log-actions", () => ({
  __esModule: true,
  ...jest.requireActual("../../../../actions/attendee-check-in-log-actions"),
  getAttendeeCheckInLogs: jest.fn(),
  exportAttendeeCheckInLogs: jest.fn(() => ({ type: "TEST_EXPORT_LOGS" })),
  clearAttendeeCheckInLogs: jest.fn(() => ({ type: "TEST_CLEAR_LOGS" }))
}));

jest.mock("openstack-uicore-foundation/lib/components/sections/panel", () => ({
  __esModule: true,
  default: ({ children }) => <div>{children}</div>
}));
jest.mock(
  "openstack-uicore-foundation/lib/components/free-text-search",
  () => ({
    __esModule: true,
    default: () => null
  })
);
jest.mock("openstack-uicore-foundation/lib/components/table", () => ({
  __esModule: true,
  default: ({ onSort }) => (
    <button type="button" onClick={() => onSort(0, "action", 1)}>
      sort
    </button>
  )
}));
jest.mock("react-bootstrap", () => ({
  Pagination: ({ onSelect }) => (
    <button type="button" onClick={() => onSelect(2)}>
      page 2
    </button>
  )
}));
jest.mock("openstack-uicore-foundation/lib/components/inputs/dropdown", () => ({
  __esModule: true,
  default: () => null
}));
// plain input: the value typed is the epoch the picker would report
jest.mock(
  "openstack-uicore-foundation/lib/components/inputs/datetimepicker",
  () => ({
    __esModule: true,
    default: ({ id, onChange }) => {
      // eslint-disable-next-line global-require
      const mockMoment = require("moment-timezone");
      return (
        <input
          data-testid={id}
          onChange={(ev) =>
            onChange({
              target: {
                value: ev.target.value
                  ? mockMoment.unix(Number(ev.target.value))
                  : null
              }
            })
          }
        />
      );
    }
  })
);

const EPOCH_FROM = 1700000000;

// stands in for the API: every call is a request that is answered, or not
let requestSeq = 0;
let failRequests = false;
const fakeGetLogs =
  (attendeeId, term, page, perPage, order, orderDir, filters) => (dispatch) => {
    requestSeq += 1;
    const requestId = requestSeq;
    dispatch({ type: REQUEST_ATTENDEE_CHECK_IN_LOGS, payload: { requestId } });
    if (failRequests) return;
    dispatch({
      type: RECEIVE_ATTENDEE_CHECK_IN_LOGS,
      payload: {
        requestId,
        order,
        orderDir,
        term,
        filters,
        response: {
          data: [
            { id: 1, action: "CHECKED_IN", source: "ADMIN_UI", created: 1 }
          ],
          current_page: 1,
          last_page: 3,
          total: 25
        }
      }
    });
  };

const renderPanel = () => {
  const store = createStore(
    combineReducers({ attendeeCheckInLogState: attendeeCheckInLogReducer }),
    applyMiddleware(thunk)
  );
  return render(
    <Provider store={store}>
      <CheckInLogPanel attendeeId={5} refreshKey="k" open onToggle={() => {}} />
    </Provider>
  );
};

const exportedDates = () =>
  exportAttendeeCheckInLogs.mock.calls.at(-1)[4].dateFilter;

const pickDateFrom = () =>
  fireEvent.change(screen.getByTestId("checkInLogDateFrom"), {
    target: { value: String(EPOCH_FROM) }
  });
const apply = () =>
  fireEvent.click(screen.getByText("check_in_log_panel.apply_filters"));
const exportCsv = () => fireEvent.click(screen.getByText("general.export"));

describe("CheckInLogPanel export", () => {
  beforeEach(() => {
    requestSeq = 0;
    failRequests = false;
    getAttendeeCheckInLogs.mockReset();
    getAttendeeCheckInLogs.mockImplementation(fakeGetLogs);
    exportAttendeeCheckInLogs.mockClear();
  });

  it("exports the applied filters, not the unapplied date inputs", () => {
    renderPanel();
    expect(getAttendeeCheckInLogs).toHaveBeenCalledTimes(1);

    // pick a date but do not apply it
    pickDateFrom();
    exportCsv();
    expect(exportedDates()).toEqual([0, 0]);

    // apply, now the export follows the displayed logs
    apply();
    expect(getAttendeeCheckInLogs).toHaveBeenCalledTimes(2);
    exportCsv();
    expect(exportedDates()).toEqual([EPOCH_FROM, 0]);
  });

  it("keeps exporting the filters on screen when applying new ones fails", () => {
    renderPanel();

    pickDateFrom();
    failRequests = true;
    apply();
    expect(getAttendeeCheckInLogs).toHaveBeenCalledTimes(2);

    // the table still shows the rows of the filters that worked
    exportCsv();
    expect(exportedDates()).toEqual([0, 0]);
  });

  describe("sorting and paging", () => {
    const lastRequest = () => {
      const call = getAttendeeCheckInLogs.mock.calls.at(-1);
      return {
        page: call[2],
        order: call[4],
        orderDir: call[5],
        dates: call[6].dateFilter
      };
    };

    it("keep the applied filters until the new ones are applied", () => {
      renderPanel();

      // a date is picked but not applied
      pickDateFrom();

      fireEvent.click(screen.getByText("sort"));
      expect(lastRequest()).toMatchObject({
        order: "action",
        orderDir: 1,
        dates: [0, 0]
      });

      fireEvent.click(screen.getByText("page 2"));
      expect(lastRequest()).toMatchObject({ page: 2, dates: [0, 0] });

      // once applied, they follow the new filters
      apply();
      fireEvent.click(screen.getByText("page 2"));
      expect(lastRequest()).toMatchObject({ page: 2, dates: [EPOCH_FROM, 0] });
    });
  });
});
