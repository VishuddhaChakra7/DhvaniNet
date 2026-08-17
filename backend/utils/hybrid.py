def combine_predictions(cnn_results, proto_results, bird_info, cnn_weight=0.7, proto_weight=0.3):
    combined = {}
    all_labels = set(cnn_results.keys()).union(set(proto_results.keys()))
    
    for label in all_labels:
        cnn_score = cnn_results.get(label, 0.0)
        proto_score = proto_results.get(label, 0.0)
        
        # normalize proto score to 0-1 range roughly, handling negative cosine sim
        proto_score = max(0.0, proto_score)
        
        final_score = cnn_weight * cnn_score + proto_weight * proto_score
        combined[label] = final_score
        
    sorted_labels = sorted(combined.items(), key=lambda x: x[1], reverse=True)
    
    top_label, top_score = sorted_labels[0]
    
    top_prediction = {
        "name": bird_info.get(top_label, {}).get("common_name", top_label),
        "confidence": top_score,
        "code": top_label
    }
    
    alternatives = []
    for label, score in sorted_labels[1:5]:
        alternatives.append({
            "name": bird_info.get(label, {}).get("common_name", label),
            "confidence": score,
            "code": label
        })
        
    return top_prediction, alternatives
