import summitEventReducer from "../summit-event-reducer";
import {
  RECEIVE_EVENT,
  SUBMISSION_PERIOD_REOPENED,
  SUBMISSION_PERIOD_CLOSED
} from "../../../actions/event-actions";
import {
  EVENT_MATERIAL_ADDED,
  EVENT_MATERIAL_UPDATED
} from "../../../actions/event-material-actions";

describe("summitEventReducer submission period", () => {
  const stateForEvent = (id, overrides = {}) => ({
    entity: {
      id,
      title: "A TALK",
      selection_plan_id: 99,
      submission_reopened_until: "",
      submission_reopened_by_id: 0,
      submission_reopened_by: null,
      ...overrides
    },
    errors: {}
  });

  const reopenedResponse = {
    submission_reopened_until: 1786550400,
    submission_reopened_by: {
      id: 5,
      first_name: "Ada",
      last_name: "Lovelace",
      email: "ada@example.org"
    }
  };

  it("applies a reopen response to the activity it was issued for", () => {
    const next = summitEventReducer(stateForEvent(42), {
      type: SUBMISSION_PERIOD_REOPENED,
      payload: { eventId: 42, response: reopenedResponse }
    });

    expect(next.entity.submission_reopened_until).toBe(1786550400);
    expect(next.entity.submission_reopened_by.first_name).toBe("Ada");
  });

  // The admin grants on activity A, navigates to B before the request finishes, B loads,
  // then A's response lands. Without the eventId guard it merges A's grant onto B.
  it("ignores a reopen response that arrives after the admin moved to another activity", () => {
    const stateOnB = stateForEvent(43);

    const next = summitEventReducer(stateOnB, {
      type: SUBMISSION_PERIOD_REOPENED,
      payload: { eventId: 42, response: reopenedResponse }
    });

    expect(next).toBe(stateOnB);
    expect(next.entity.submission_reopened_until).toBe("");
    expect(next.entity.submission_reopened_by).toBeNull();
  });

  it("clears the grant on the activity the close was issued for", () => {
    const granted = stateForEvent(42, {
      submission_reopened_until: 1786550400,
      submission_reopened_by_id: 5,
      submission_reopened_by: { id: 5 }
    });

    const next = summitEventReducer(granted, {
      type: SUBMISSION_PERIOD_CLOSED,
      payload: { eventId: 42 }
    });

    expect(next.entity.submission_reopened_until).toBe("");
    expect(next.entity.submission_reopened_by_id).toBe(0);
    expect(next.entity.submission_reopened_by).toBeNull();
  });

  it("ignores a close response that arrives after the admin moved to another activity", () => {
    const grantedOnB = stateForEvent(43, {
      submission_reopened_until: 1786550400,
      submission_reopened_by_id: 5,
      submission_reopened_by: { id: 5 }
    });

    const next = summitEventReducer(grantedOnB, {
      type: SUBMISSION_PERIOD_CLOSED,
      payload: { eventId: 42 }
    });

    expect(next).toBe(grantedOnB);
    expect(next.entity.submission_reopened_until).toBe(1786550400);
  });

  // The server sends null for an ungranted window, and this response does not pass
  // through normalizeEventResponse, so the nulls arrive as real nulls rather than "".
  it("coerces a null reopen response back to the empty-state defaults", () => {
    const next = summitEventReducer(stateForEvent(42), {
      type: SUBMISSION_PERIOD_REOPENED,
      payload: {
        eventId: 42,
        response: {
          submission_reopened_until: null,
          submission_reopened_by_id: null,
          submission_reopened_by: null
        }
      }
    });

    expect(next.entity.submission_reopened_until).toBe("");
    expect(next.entity.submission_reopened_by_id).toBe(0);
    expect(next.entity.submission_reopened_by).toBeNull();
  });
});

describe("summitEventReducer materials", () => {
  const SLIDE_URL =
    "https://cdn.example.com/summits/13/slides/deck-v2.pdf?Expires=1&Signature=abc";

  // as summit-api serializes a slide with a file: no filename, URL in link
  const slideWithFile = {
    id: 24923,
    class_name: "PresentationSlide",
    name: "Deck",
    display_on_site: true,
    link: SLIDE_URL,
    has_file: true
  };

  const findMaterial = (state, id) =>
    state.entity.materials.find((m) => m.id === id);

  it("derives the filename of a slide with a file when the event loads", () => {
    const next = summitEventReducer(undefined, {
      type: RECEIVE_EVENT,
      payload: {
        response: {
          id: 8372,
          slides: [slideWithFile],
          links: [
            {
              id: 2,
              class_name: "PresentationLink",
              link: "https://example.com/talk",
              has_file: false
            }
          ],
          media_uploads: [
            {
              id: 3,
              class_name: "PresentationMediaUpload",
              filename: "video.mp4",
              media_upload_type: { id: 7 }
            }
          ]
        }
      }
    });

    expect(findMaterial(next, 24923).filename).toBe("deck-v2.pdf");
    expect(findMaterial(next, 2).filename).toBeUndefined();
    expect(findMaterial(next, 3).filename).toBe("video.mp4");
  });

  it("derives the filename of a slide added or updated from the material page", () => {
    const state = { entity: { id: 8372, materials: [] }, errors: {} };

    const added = summitEventReducer(state, {
      type: EVENT_MATERIAL_ADDED,
      payload: { response: slideWithFile }
    });
    expect(findMaterial(added, 24923).filename).toBe("deck-v2.pdf");

    const updated = summitEventReducer(added, {
      type: EVENT_MATERIAL_UPDATED,
      payload: {
        response: {
          ...slideWithFile,
          link: "https://cdn.example.com/summits/13/slides/deck-v3.pdf"
        }
      }
    });
    expect(updated.entity.materials).toHaveLength(1);
    expect(findMaterial(updated, 24923).filename).toBe("deck-v3.pdf");
  });
});
