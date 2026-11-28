# Local inference experiment

The experiment uses the released A8N CLI commands from the checkout and a local llama.cpp CPU server. A8N's keyless Ollama provider sends the normal Chat Completions request to loopback. No external inference service, API key or replacement model responses are involved. Node.js v24.22.3 was used for the experiment.

## Reproduce the constrained run

On Linux x86-64, from the repository root:

```bash
repo=$PWD
evidence=$repo/docs/evidence/local-model
runtime=$(mktemp -d)
cd "$runtime"
curl -fL -o llama.tgz https://github.com/ggml-org/llama.cpp/releases/download/b12839/llama-b12839-bin-ubuntu-x64.tar.gz
curl -fL -o qwen.gguf https://huggingface.co/bartowski/Qwen2.5-0.5B-Instruct-GGUF/resolve/41ba88dbac95fed2528c92514c131d73eb5a174b/Qwen2.5-0.5B-Instruct-Q4_K_M.gguf
sha256sum -c <<'HASHES'
96a623014e5c76f3e75b0527debcc054cfdeffaed0e64f88bf77745af3a66e8d  llama.tgz
6eb923e7d26e9cea28811e1a8e852009b21242fb157b26149d3b188f3a8c8653  qwen.gguf
HASHES
tar -xzf llama.tgz
./llama-b12839/llama-server -m qwen.gguf -a qwen-map --host 127.0.0.1 --port 18084 -c 4096 -np 1 -t 1 -tb 1 --temp 0 --seed 42 -n 1000 --grammar-file "$evidence/map.gbnf" >server.log 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for attempt in $(seq 1 60); do
  curl -fsS http://127.0.0.1:18084/health >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS http://127.0.0.1:18084/health
export A8N_MODEL_TIMEOUT_MS=300000
provider=(--provider ollama --base-url http://127.0.0.1:18084/v1 --model qwen-map)
cli=$repo/bin/a8nexus.mjs
node "$cli" generate first.json --prompt-file "$evidence/requirements.txt" "${provider[@]}"
node "$cli" verify first.json --fixtures "$evidence/fixtures.json"
```

The GBNF grammar fixes a three-node HTTP 200 numerical mapping graph and its n8n serialization. It allows the model to choose the workflow title, webhook path, input field, output field, one of four operators, and a numeric operand. The acceptance fixtures were written before the first model call and never supplied to the model. Re-running generation may produce different drafts on other hardware. Replaying the recorded artifacts checks their actual behavior without another model call.

## Observed failures

The unconstrained 0.5B model failed to produce a valid workflow on its initial attempt. The next request hit the default 60-second deadline. A separate unconstrained run with a different numeric workflow included as an example and a 300-second deadline produced invalid JSON on all three attempts.

Using constrained decoding and the short requirements, the model selected the correct path but emitted `value + 3` under the field `value`. All three fixtures failed. The files `initial-workflow.json` and `rejected-native.json` capture that result. A fresh generation using `refined.txt` passed all three status/body fixtures but chose the wrong route, `a8nexus-triple`. The native fixture verification does not exercise the public URL.

A follow-up through `a8n prompt` on the rejected draft with `correction.txt` preserved its incorrect calculation. A fresh `generate` with `accepted-prompt.txt` named the exact route, fields and arithmetic expression. It produced `accepted-workflow.json` on its first attempt. The workflow passed all three frozen status/body comparisons and all three real HTTP requests to the independently specified `POST /triple` on the compiled server. The same HTTP check returned 404 against the earlier draft with the wrong route. This is a single, grammar-assisted numeric mapping under explicit requirements.

With the same server running, generate a fresh candidate and exercise its HTTP target:

```bash
node "$cli" generate candidate.json --prompt-file "$evidence/accepted-prompt.txt" "${provider[@]}"
node "$cli" verify candidate.json --fixtures "$evidence/fixtures.json"
node "$cli" build candidate.json --preset http --out candidate-native
node "$evidence/check-http.mjs" candidate-native/server.mjs
```

Replay the accepted result directly from the repository root:

```bash
evidence=docs/evidence/local-model
out=$(mktemp -d)
node bin/a8nexus.mjs verify "$evidence/accepted-workflow.json" --fixtures "$evidence/fixtures.json"
node bin/a8nexus.mjs build "$evidence/accepted-workflow.json" --preset http --out "$out/native"
node "$evidence/check-http.mjs" "$out/native/server.mjs"
```
