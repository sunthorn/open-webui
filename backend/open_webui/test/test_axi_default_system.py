"""axi: the plain chat model (no saved Models row) still gets the default
system prompt from DEFAULT_MODEL_PARAMS — background tasks never do."""
from open_webui.utils.payload import default_system_prompt

DEFAULTS = {"function_calling": "native", "system": "You are axi."}


def test_a_chat_turn_gets_the_default_system_prompt():
    assert default_system_prompt(DEFAULTS, {"chat_id": "c1"}) == "You are axi."
    assert default_system_prompt(DEFAULTS, None) == "You are axi."


def test_background_tasks_never_get_it():
    assert default_system_prompt(DEFAULTS, {"task": "title_generation", "chat_id": "c1"}) is None


def test_no_default_means_nothing():
    assert default_system_prompt({}, {"chat_id": "c1"}) is None
    assert default_system_prompt(None, None) is None
    assert default_system_prompt({"system": "   "}, None) is None
