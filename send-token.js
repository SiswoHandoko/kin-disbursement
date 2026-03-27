const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
require("dotenv").config();

const INPUT_CSV_PATH = path.join(__dirname, "input", "list.csv");
const OUTPUT_DIR_PATH = path.join(__dirname, "output");
const OUTPUT_CSV_PATH = path.join(OUTPUT_DIR_PATH, "list_output.csv");

const ERC20_ABI = [
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)",
    "function transfer(address to, uint256 amount) returns (bool)",
];

function getTimestampLabel() {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    return `${yyyy}${mm}${dd}_${hh}${mi}${ss}`;
}

function getRequiredEnv(name) {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`ENV ${name} is not set in .env file`);
    }
    return value;
}

function parseCsvLine(line) {
    const values = [];
    let current = "";
    let insideQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
        const char = line[i];
        const nextChar = line[i + 1];

        if (char === '"') {
            if (insideQuotes && nextChar === '"') {
                current += '"';
                i += 1;
            } else {
                insideQuotes = !insideQuotes;
            }
            continue;
        }

        if (char === "," && !insideQuotes) {
            values.push(current.trim());
            current = "";
            continue;
        }

        current += char;
    }

    values.push(current.trim());
    return values;
}

function readInputCsv(filePath) {
    if (!fs.existsSync(filePath)) {
        throw new Error(`Input file not found: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, "utf8").trim();
    if (!content) {
        throw new Error("input/list.csv is empty");
    }

    const lines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    if (lines.length < 2) {
        throw new Error("CSV must contain at least a header and 1 data row");
    }

    const headers = parseCsvLine(lines[0]);
    const requiredHeaders = ["wallet_address", "amount"];
    for (const requiredHeader of requiredHeaders) {
        if (!headers.includes(requiredHeader)) {
            throw new Error(`Required header not found: ${requiredHeader}`);
        }
    }

    const rows = lines.slice(1).map((line, index) => {
        const cols = parseCsvLine(line);
        const row = {};
        for (let i = 0; i < headers.length; i += 1) {
            row[headers[i]] = cols[i] ?? "";
        }
        row.row_number = String(index + 1);
        return row;
    });

    return { headers, rows };
}

function csvEscape(value) {
    const stringValue = value == null ? "" : String(value);
    if (/["\n,]/.test(stringValue)) {
        return `"${stringValue.replace(/"/g, '""')}"`;
    }
    return stringValue;
}

function writeCsv(filePath, headers, rows) {
    const lines = [headers.join(",")];
    for (const row of rows) {
        const line = headers.map((header) => csvEscape(row[header] ?? "")).join(",");
        lines.push(line);
    }
    fs.writeFileSync(filePath, `${lines.join("\n")}\n`, "utf8");
}

function getErrorMessage(error) {
    if (!error) {
        return "Unknown error";
    }
    if (typeof error === "string") {
        return error;
    }
    if (typeof error.shortMessage === "string") {
        return error.shortMessage;
    }
    if (typeof error.reason === "string") {
        return error.reason;
    }
    if (typeof error.message === "string") {
        return error.message;
    }
    return JSON.stringify(error);
}

async function main() {
    const privateKey = getRequiredEnv("PRIVATE_KEY");
    const rpcUrl = getRequiredEnv("RPC");
    const tokenAddress = getRequiredEnv("KIN_TOKEN_ADDRESS");

    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const wallet = new ethers.Wallet(privateKey, provider);

    if (!ethers.isAddress(tokenAddress)) {
        throw new Error("KIN_TOKEN_ADDRESS is invalid");
    }

    const tokenContract = new ethers.Contract(tokenAddress, ERC20_ABI, wallet);
    const [decimals, symbol, network] = await Promise.all([
        tokenContract.decimals(),
        tokenContract.symbol(),
        provider.getNetwork(),
    ]);

    console.log(`Network chainId: ${network.chainId}`);
    console.log(`Sender wallet: ${wallet.address}`);
    console.log(`Token: ${symbol} (decimals: ${decimals})`);

    const { headers: inputHeaders, rows } = readInputCsv(INPUT_CSV_PATH);

    fs.mkdirSync(OUTPUT_DIR_PATH, { recursive: true });
    const txHashFilePath = path.join(
        OUTPUT_DIR_PATH,
        `tx_hashes_${getTimestampLabel()}.csv`
    );

    const outputRows = [];
    for (const row of rows) {
        const rowNo = row.no || row.row_number;
        const toAddress = (row.wallet_address || "").trim();
        const amountText = (row.amount || "").trim();

        const result = {
            ...row,
            tx_hash: "",
            status: "failed",
            error_message: "",
        };

        try {
            if (!ethers.isAddress(toAddress)) {
                throw new Error(`wallet_address is invalid: ${toAddress}`);
            }
            if (!amountText) {
                throw new Error("amount is empty");
            }

            const amountInWei = ethers.parseUnits(amountText, decimals);
            if (amountInWei <= 0n) {
                throw new Error("amount must be greater than 0");
            }

            console.log(
                `Sending row ${rowNo}: ${amountText} ${symbol} to ${toAddress} ...`
            );
            const tx = await tokenContract.transfer(toAddress, amountInWei);
            console.log(`  tx submitted: ${tx.hash}`);

            await tx.wait();
            console.log(`  tx confirmed: ${tx.hash}`);

            result.tx_hash = tx.hash;
            result.status = "success";
        } catch (error) {
            result.error_message = getErrorMessage(error);
            console.error(`  row ${rowNo} failed: ${result.error_message}`);
        }

        outputRows.push(result);
    }

    const outputHeaders = [...inputHeaders, "tx_hash", "status", "error_message"];
    writeCsv(OUTPUT_CSV_PATH, outputHeaders, outputRows);

    const hashRows = outputRows.map((row) => ({
        no: row.no || row.row_number || "",
        wallet_address: row.wallet_address || "",
        amount: row.amount || "",
        tx_hash: row.tx_hash || "",
        status: row.status || "",
    }));
    writeCsv(txHashFilePath, ["no", "wallet_address", "amount", "tx_hash", "status"], hashRows);

    const successCount = outputRows.filter((row) => row.status === "success").length;
    const failedCount = outputRows.length - successCount;

    console.log("");
    console.log(`Done. Success: ${successCount}, Failed: ${failedCount}`);
    console.log(`Detailed output: ${OUTPUT_CSV_PATH}`);
    console.log(`Tx hash output: ${txHashFilePath}`);
}

main().catch((error) => {
    console.error("Fatal error:", getErrorMessage(error));
    process.exitCode = 1;
});
