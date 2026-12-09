// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// @title FarmData
/// @notice Menyimpan sidik jari (hash) data sensor irigasi di blockchain.
///         Yang disimpan adalah HASH, bukan data mentah. Jika data asli diubah,
///         hash tidak akan cocok -> ketahuan dipalsukan.
contract FarmData {
    struct Record {
        string deviceId;    // id perangkat sensor
        string dataHash;    // hash SHA256 dari record (chained hash dari gateway.js)
        string previousHash;// hash record sebelumnya (rantai)
        string decision;    // keputusan irigasi: STANDBY / IRRIGATE / REJECTED_BY_MULTISIG
        uint256 timestamp;  // waktu blok (block.timestamp)
    }

    Record[] public records;

    event DataStored(
        uint256 indexed index,
        string deviceId,
        string dataHash,
        string decision,
        uint256 timestamp
    );

    /// @notice Simpan satu record hash ke blockchain.
    function storeData(
        string memory _deviceId,
        string memory _dataHash,
        string memory _previousHash,
        string memory _decision
    ) public {
        records.push(
            Record(_deviceId, _dataHash, _previousHash, _decision, block.timestamp)
        );
        emit DataStored(
            records.length - 1,
            _deviceId,
            _dataHash,
            _decision,
            block.timestamp
        );
    }

    /// @notice Ambil satu record berdasarkan index.
    function getRecord(uint256 index)
        public
        view
        returns (
            string memory,
            string memory,
            string memory,
            string memory,
            uint256
        )
    {
        Record memory r = records[index];
        return (r.deviceId, r.dataHash, r.previousHash, r.decision, r.timestamp);
    }

    /// @notice Jumlah record yang tersimpan.
    function getCount() public view returns (uint256) {
        return records.length;
    }

    /// @notice Verifikasi: apakah hash yang diberikan cocok dengan yang tersimpan di index tsb.
    function verifyHash(uint256 index, string memory _dataHash)
        public
        view
        returns (bool)
    {
        return
            keccak256(bytes(records[index].dataHash)) ==
            keccak256(bytes(_dataHash));
    }
}
