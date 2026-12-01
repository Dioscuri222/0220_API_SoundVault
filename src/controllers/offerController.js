const pool = require('../config/db');

// 1. POST /api/offers — Pengajuan Penawaran Harga (NEGO & DIRECT_BUY) (REQ-23, REQ-24, REQ-25)
const createOffer = async (req, res) => {
  const buyerId = req.user.id_user;
  const { item_id, offer_type, offered_price } = req.body;

  if (!item_id || !offer_type) {
    return res.status(400).json({
      success: false,
      message: 'item_id dan offer_type wajib diisi'
    });
  }

  const normalizedType = String(offer_type).toUpperCase();
  if (!['NEGO', 'DIRECT_BUY'].includes(normalizedType)) {
    return res.status(400).json({
      success: false,
      message: 'offer_type harus bernilai NEGO atau DIRECT_BUY'
    });
  }

  try {
    // Cek keberadaan produk pada listing_items
    const itemResult = await pool.query(
      'SELECT id_item, seller_id, item_name, price, status FROM listing_items WHERE id_item = $1',
      [item_id]
    );

    if (itemResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Produk listing tidak ditemukan'
      });
    }

    const listing = itemResult.rows[0];

    // BR-2 & REQ-24: Pemilik barang dilarang menawar produknya sendiri
    if (listing.seller_id === buyerId) {
      return res.status(400).json({
        success: false,
        message: 'Anda tidak dapat mengajukan penawaran pada produk milik sendiri'
      });
    }

    // REQ-24: Produk harus berstatus AVAILABLE
    if (listing.status !== 'AVAILABLE') {
      return res.status(409).json({
        success: false,
        message: `Produk sudah berstatus ${listing.status} dan tidak dapat ditawar`
      });
    }

    // REQ-23: DIRECT_BUY otomatis memakai harga listing, NEGO memakai input manual > 0
    let finalPrice;
    if (normalizedType === 'DIRECT_BUY') {
      finalPrice = Number(listing.price);
    } else {
      finalPrice = Number(offered_price);
      if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
        return res.status(400).json({
          success: false,
          message: 'Nominal harga tawaran (offered_price) harus lebih dari 0'
        });
      }
    }

    // BR-3 & REQ-24: Maksimal 1 tawaran PENDING aktif per pembeli untuk produk yang sama
    const existingPending = await pool.query(
      `SELECT id_offer FROM transaction_offers
       WHERE item_id = $1 AND buyer_id = $2 AND status = 'PENDING'`,
      [item_id, buyerId]
    );

    if (existingPending.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'Anda sudah memiliki penawaran berstatus PENDING pada produk ini'
      });
    }

    // REQ-25: Simpan penawaran baru dengan status awal PENDING
    const insertResult = await pool.query(
      `INSERT INTO transaction_offers (item_id, buyer_id, offered_price, offer_type, status)
       VALUES ($1, $2, $3, $4, 'PENDING')
       RETURNING *`,
      [item_id, buyerId, finalPrice, normalizedType]
    );

    return res.status(201).json({
      success: true,
      message:
        normalizedType === 'DIRECT_BUY'
          ? 'Permintaan beli langsung berhasil dikirim'
          : 'Penawaran harga berhasil dikirim',
      data: insertResult.rows[0]
    });
  } catch (error) {
    console.error('Error createOffer:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat mengajukan penawaran'
    });
  }
};

// 2. GET /api/offers — Daftar Penawaran Keluar & Masuk + Pencarian & Filter Status (REQ-26, REQ-27)
const getOffers = async (req, res) => {
  const userId = req.user.id_user;
  const { type = 'outgoing', status, search } = req.query;

  const normalizedType = String(type).toLowerCase();
  if (!['outgoing', 'incoming'].includes(normalizedType)) {
    return res.status(400).json({
      success: false,
      message: 'Parameter type harus bernilai outgoing atau incoming'
    });
  }

  try {
    const conditions = [];
    const params = [];

    // Filter peran dalam transaksi: outgoing (buyer) vs incoming (seller)
    params.push(userId);
    if (normalizedType === 'incoming') {
      conditions.push(`l.seller_id = $${params.length}`);
    } else {
      conditions.push(`o.buyer_id = $${params.length}`);
    }

    // Filter status penawaran opsional
    if (status && String(status).trim() !== '') {
      const normalizedStatus = String(status).trim().toUpperCase();
      const allowedStatuses = ['PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED', 'COMPLETED'];
      if (!allowedStatuses.includes(normalizedStatus)) {
        return res.status(400).json({
          success: false,
          message: 'Filter status penawaran tidak valid'
        });
      }
      params.push(normalizedStatus);
      conditions.push(`o.status = $${params.length}`);
    }

    // Pencarian kata kunci nama produk atau merek opsional
    if (search && String(search).trim() !== '') {
      params.push(`%${String(search).trim()}%`);
      conditions.push(`(l.item_name ILIKE $${params.length} OR b.brand_name ILIKE $${params.length})`);
    }

    const query = `
      SELECT
        o.id_offer,
        o.item_id,
        o.buyer_id,
        o.offered_price,
        o.offer_type,
        o.status,
        o.created_at,
        o.updated_at,
        l.seller_id,
        l.item_name,
        l.category,
        l.item_condition,
        l.price AS listing_price,
        l.status AS listing_status,
        b.brand_name,
        buyer.nama_lengkap AS buyer_name,
        buyer.no_telepon AS buyer_phone,
        seller.nama_lengkap AS seller_name,
        seller.no_telepon AS seller_phone
      FROM transaction_offers o
      JOIN listing_items l ON o.item_id = l.id_item
      JOIN audio_brands b ON l.brand_id = b.id_brand
      JOIN users buyer ON o.buyer_id = buyer.id_user
      JOIN users seller ON l.seller_id = seller.id_user
      WHERE ${conditions.join(' AND ')}
      ORDER BY o.created_at DESC
    `;

    const result = await pool.query(query, params);

    return res.status(200).json({
      success: true,
      message: 'Daftar penawaran berhasil dimuat',
      data: result.rows
    });
  } catch (error) {
    console.error('Error getOffers:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat memuat daftar penawaran'
    });
  }
};

// 3. PATCH /api/offers/:id/respond — Persetujuan / Penolakan Penawaran oleh Penjual (REQ-28, REQ-29, NFR-5)
const respondOffer = async (req, res) => {
  const sellerId = req.user.id_user;
  const offerId = req.params.id;
  const { action } = req.body;

  const normalizedAction = String(action || '').toUpperCase();
  if (!['ACCEPTED', 'REJECTED'].includes(normalizedAction)) {
    return res.status(400).json({
      success: false,
      message: 'action harus bernilai ACCEPTED atau REJECTED'
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Kunci baris penawaran dan listing terkait selama transaksi berjalan
    const offerResult = await client.query(
      `SELECT
         o.id_offer,
         o.item_id,
         o.buyer_id,
         o.offered_price,
         o.offer_type,
         o.status,
         l.seller_id,
         l.status AS listing_status
       FROM transaction_offers o
       JOIN listing_items l ON o.item_id = l.id_item
       WHERE o.id_offer = $1
       FOR UPDATE OF o, l`,
      [offerId]
    );

    if (offerResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Data penawaran tidak ditemukan'
      });
    }

    const offer = offerResult.rows[0];

    // REQ-28: Hanya pemilik produk (seller_id) yang boleh merespon tawaran masuk
    if (offer.seller_id !== sellerId) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        success: false,
        message: 'Anda tidak memiliki hak untuk merespon penawaran pada produk ini'
      });
    }

    // Pastikan tawaran masih PENDING
    if (offer.status !== 'PENDING') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Penawaran sudah berstatus ${offer.status} dan tidak dapat diubah`
      });
    }

    if (normalizedAction === 'REJECTED') {
      const rejectResult = await client.query(
        `UPDATE transaction_offers
         SET status = 'REJECTED', updated_at = CURRENT_TIMESTAMP
         WHERE id_offer = $1
         RETURNING *`,
        [offerId]
      );

      await client.query('COMMIT');
      return res.status(200).json({
        success: true,
        message: 'Penawaran berhasil ditolak',
        data: rejectResult.rows[0]
      });
    }

    // Cabang ACCEPTED: pastikan barang masih AVAILABLE
    if (offer.listing_status !== 'AVAILABLE') {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: `Produk sudah berstatus ${offer.listing_status}`
      });
    }

    // REQ-29 & BR-4: Eksekusi atomik 3 langkah
    // (1) Setujui tawaran terpilih -> ACCEPTED
    const acceptResult = await client.query(
      `UPDATE transaction_offers
       SET status = 'ACCEPTED', updated_at = CURRENT_TIMESTAMP
       WHERE id_offer = $1
       RETURNING *`,
      [offerId]
    );

    // (2) Kunci status produk menjadi SOLD
    await client.query(
      `UPDATE listing_items
       SET status = 'SOLD'
       WHERE id_item = $1`,
      [offer.item_id]
    );

    // (3) Tolak otomatis seluruh tawaran PENDING lain untuk item yang sama
    await client.query(
      `UPDATE transaction_offers
       SET status = 'REJECTED', updated_at = CURRENT_TIMESTAMP
       WHERE item_id = $1 AND id_offer <> $2 AND status = 'PENDING'`,
      [offer.item_id, offerId]
    );

    await client.query('COMMIT');

    return res.status(200).json({
      success: true,
      message: 'Penawaran disetujui. Status produk diperbarui menjadi SOLD',
      data: acceptResult.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error respondOffer:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat memproses respon penawaran'
    });
  } finally {
    client.release();
  }
};

// 4. PATCH /api/offers/:id/cancel — Pembatalan Penawaran oleh Pembeli (REQ-30)
const cancelOffer = async (req, res) => {
  const buyerId = req.user.id_user;
  const offerId = req.params.id;

  try {
    const offerResult = await pool.query(
      'SELECT id_offer, buyer_id, status FROM transaction_offers WHERE id_offer = $1',
      [offerId]
    );

    if (offerResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Data penawaran tidak ditemukan'
      });
    }

    const offer = offerResult.rows[0];

    // Hanya pengaju tawaran (buyer_id) yang berhak membatalkan
    if (offer.buyer_id !== buyerId) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak berhak membatalkan penawaran milik pengguna lain'
      });
    }

    // REQ-30: Tolak pembatalan jika sudah diproses penjual (bukan PENDING)
    if (offer.status !== 'PENDING') {
      return res.status(409).json({
        success: false,
        message: `Penawaran sudah berstatus ${offer.status} dan tidak dapat dibatalkan`
      });
    }

    const updateResult = await pool.query(
      `UPDATE transaction_offers
       SET status = 'CANCELLED', updated_at = CURRENT_TIMESTAMP
       WHERE id_offer = $1
       RETURNING *`,
      [offerId]
    );

    return res.status(200).json({
      success: true,
      message: 'Penawaran berhasil dibatalkan',
      data: updateResult.rows[0]
    });
  } catch (error) {
    console.error('Error cancelOffer:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat membatalkan penawaran'
    });
  }
};

// 5. PATCH /api/offers/:id/complete — Tandai Transaksi Selesai Setelah Ekspor Kwitansi PDF (REQ-36)
const completeOffer = async (req, res) => {
  const userId = req.user.id_user;
  const offerId = req.params.id;

  try {
    const offerResult = await pool.query(
      `SELECT o.id_offer, o.buyer_id, o.status, l.seller_id
       FROM transaction_offers o
       JOIN listing_items l ON o.item_id = l.id_item
       WHERE o.id_offer = $1`,
      [offerId]
    );

    if (offerResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Data transaksi tidak ditemukan'
      });
    }

    const offer = offerResult.rows[0];

    // Hanya pembeli atau penjual yang terlibat dalam transaksi tersebut
    if (offer.buyer_id !== userId && offer.seller_id !== userId) {
      return res.status(403).json({
        success: false,
        message: 'Anda tidak terlibat dalam transaksi ini'
      });
    }

    if (offer.status === 'COMPLETED') {
      return res.status(200).json({
        success: true,
        message: 'Transaksi sudah berstatus COMPLETED',
        data: offer
      });
    }

    if (offer.status !== 'ACCEPTED') {
      return res.status(409).json({
        success: false,
        message: 'Hanya transaksi berstatus ACCEPTED yang dapat diselesaikan'
      });
    }

    const updateResult = await pool.query(
      `UPDATE transaction_offers
       SET status = 'COMPLETED', updated_at = CURRENT_TIMESTAMP
       WHERE id_offer = $1
       RETURNING *`,
      [offerId]
    );

    return res.status(200).json({
      success: true,
      message: 'Status transaksi berhasil diperbarui menjadi COMPLETED',
      data: updateResult.rows[0]
    });
  } catch (error) {
    console.error('Error completeOffer:', error);
    return res.status(500).json({
      success: false,
      message: 'Terjadi kesalahan server saat menyelesaikan transaksi'
    });
  }
};

module.exports = {
  createOffer,
  getOffers,
  respondOffer,
  cancelOffer,
  completeOffer
};