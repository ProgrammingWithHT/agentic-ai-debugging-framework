"""Start training, from the last checkpoint when there is one."""
import json
import pathlib

from training.model import Tagger

CHECKPOINT = pathlib.Path(__file__).parent.parent / "checkpoints" / "best.json"


def resume(model, path):
    """Load the saved weights into `model` and return the epoch they are from."""
    state = json.loads(path.read_text())
    model.load_state_dict(state["weights"])
    return state["epoch"]


def start_training(path=CHECKPOINT):
    model = Tagger()
    epoch = resume(model, path) if path.exists() else 0
    return model, epoch
