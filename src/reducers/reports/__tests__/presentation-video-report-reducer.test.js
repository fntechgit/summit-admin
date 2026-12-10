import presentationVideoReportReducer from "../presentation-video-report-reducer";
import {
  RECEIVE_PRESENTATION_VIDEO_REPORT,
  REQUEST_PRESENTATION_VIDEO_REPORT
} from "../../../actions/report-actions";

const requested = presentationVideoReportReducer(undefined, {
  type: REQUEST_PRESENTATION_VIDEO_REPORT,
  payload: {
    term: "",
    trackIds: [],
    roomIds: [],
    order: "start_date",
    orderDir: 1,
    summitTZ: "America/Chicago"
  }
});

const receive = (data) =>
  presentationVideoReportReducer(requested, {
    type: RECEIVE_PRESENTATION_VIDEO_REPORT,
    payload: { response: { data } }
  });

describe("presentationVideoReportReducer", () => {
  it("keeps presentations with a video or still to be recorded", () => {
    const state = receive([
      { id: 1, to_record: false, videos: [{ youtube_id: "a" }] },
      { id: 2, to_record: true, videos: [] },
      { id: 3, to_record: false, videos: [] }
    ]);

    expect(state.events.map((e) => e.id)).toEqual([1, 2]);
  });

  it("shows the time in the summit time zone, the tag names and the first video", () => {
    const state = receive([
      {
        id: 1,
        start_date: 1791903600,
        end_date: 1791907200,
        tags: [{ tag: "ai" }, { tag: "cloud" }],
        videos: [
          { youtube_id: "first", external_url: "https://v/first" },
          { youtube_id: "second", external_url: "https://v/second" }
        ]
      },
      { id: 2, start_date: null, end_date: null, to_record: true }
    ]);

    expect(
      state.events.map(({ time, tagNames, youtubeId, externalUrl }) => ({
        time,
        tagNames,
        youtubeId,
        externalUrl
      }))
    ).toEqual([
      {
        time: "Tue, Oct 13 2026 10:00 am - 11:00 am",
        tagNames: "ai, cloud",
        youtubeId: "first",
        externalUrl: "https://v/first"
      },
      { time: "", tagNames: "", youtubeId: "", externalUrl: "" }
    ]);
  });
});
