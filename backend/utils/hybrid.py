
import math


def _softmax(scores, temperature):
    if temperature <= 0:
        raise ValueError("Temperature must be positive.")

    labels = list(scores.keys())
    values = [float(scores[label]) / temperature for label in labels]

    if not values or not all(math.isfinite(v) for v in values):
        raise ValueError("Scores must be non-empty and finite.")

    max_value = max(values)
    exp_values = [math.exp(v - max_value) for v in values]
    denominator = sum(exp_values)

    return {
        label: value / denominator
        for label, value in zip(labels, exp_values)
    }


def combine_predictions(
    cnn_results,
    proto_results,
    bird_info,
    cnn_weight=0.7,
    proto_weight=0.3,
    cnn_temperature=1.0,
    proto_temperature=1.0,
    all_labels=None,
):
    # Validate and normalize the weights.
    if cnn_weight < 0 or proto_weight < 0:
        raise ValueError("Weights cannot be negative.")

    total_weight = cnn_weight + proto_weight
    if total_weight <= 0:
        raise ValueError("At least one weight must be positive.")

    cnn_weight /= total_weight
    proto_weight /= total_weight

    if all_labels is None:
        all_labels = sorted(
            set(cnn_results) | set(proto_results)
        )

    if not all_labels:
        raise ValueError("No species labels provided.")

    # Both prediction functions should normally provide all 50 classes.
    missing_cnn = set(all_labels) - set(cnn_results)
    missing_proto = set(all_labels) - set(proto_results)

    if missing_cnn or missing_proto:
        raise ValueError(
            "Incomplete predictions. "
            f"CNN missing: {sorted(missing_cnn)}; "
            f"prototype missing: {sorted(missing_proto)}"
        )

    cnn_probs = _softmax(cnn_results, cnn_temperature)
    proto_probs = _softmax(proto_results, proto_temperature)

    combined = {
        label: (
            cnn_weight * cnn_probs[label]
            + proto_weight * proto_probs[label]
        )
        for label in all_labels
    }

    ranked = sorted(
        combined.items(),
        key=lambda item: item[1],
        reverse=True
    )

    def format_prediction(label, score):
        info = bird_info.get(label, {})
        return {
            "name": info.get("common_name", label),
            "scientific_name": info.get("scientific_name", ""),
            "confidence": float(score),
            "code": label
        }

    top_label, top_score = ranked[0]
    top_prediction = format_prediction(top_label, top_score)

    alternatives = [
        format_prediction(label, score)
        for label, score in ranked[1:5]
    ]

    return top_prediction, alternatives
