def _edit_distance(a, b):
    m, n = len(a), len(b)
    dp = list(range(n + 1))
    for i in range(1, m + 1):
        prev = dp[0]
        dp[0] = i
        for j in range(1, n + 1):
            temp = dp[j]
            if a[i - 1] == b[j - 1]:
                dp[j] = prev
            else:
                dp[j] = 1 + min(prev, dp[j], dp[j - 1])
            prev = temp
    return dp[n]


_CER_MAX_CHARS = 5000
_WER_MAX_WORDS = 1000


def compute_cer(reference: str, hypothesis: str) -> float:
    if not reference:
        return 0.0 if not hypothesis else 1.0
    ref = reference[:_CER_MAX_CHARS]
    hyp = hypothesis[:_CER_MAX_CHARS]
    return _edit_distance(ref, hyp) / len(reference)


def compute_wer(reference: str, hypothesis: str) -> float:
    ref_words = reference.split()
    if not ref_words:
        return 0.0 if not hypothesis.split() else 1.0
    all_ref_words = ref_words
    hyp_words = hypothesis.split()
    ref_words = ref_words[:_WER_MAX_WORDS]
    hyp_words = hyp_words[:_WER_MAX_WORDS]
    return _edit_distance(ref_words, hyp_words) / len(all_ref_words)
